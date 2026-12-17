import { z } from "zod";
import { spaceGrantSchema, type AccessTokenInfo, type AccessScope, type AccessInput, type SpaceGrant, type PersonalScope } from "../shared/AccessContracts.ts";

const grantStorageSchema = z.union([z.array(spaceGrantSchema), z.strictObject({ fullAccess: z.literal(true), grants: z.array(spaceGrantSchema) })]);

type TokenRow = Omit<AccessTokenInfo, "grants" | "personalScopes" | "legacy" | "expiresAt" | "fullAccess"> & { spaceId: number; scopes: string; grants: string | null; personalScopes: string; expiresAt: string };

export class AccessRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private static readonly columns = "id,space_id AS spaceId,name,scopes,grants,personal_scopes AS personalScopes,created_at AS createdAt,expires_at AS expiresAt,revoked_at AS revokedAt";

    // The empty stored expiration represents an explicitly indefinite credential; existing dates remain unchanged.
    private hydrate(row: TokenRow): AccessTokenInfo {
        const { spaceId, scopes, grants, personalScopes, expiresAt, ...info } = row;

        const stored = grants === null ? [{ spaceId, scopes: JSON.parse(scopes) as AccessScope[] }] : grantStorageSchema.parse(JSON.parse(grants));
        const fullAccess = !Array.isArray(stored);

        return { ...info, expiresAt: expiresAt || null, legacy: grants === null, fullAccess, grants: Array.isArray(stored) ? stored : stored.grants, personalScopes: JSON.parse(personalScopes) as PersonalScope[] };
    }

    private encodeGrants(grants: SpaceGrant[], fullAccess: boolean) {
        return JSON.stringify(fullAccess ? { fullAccess: true, grants } : grants);
    }

    listSpaceIds() {
        return this.sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id").toArray().map(space => space.id);
    }

    list() {
        return this.sql.exec<TokenRow>("SELECT " + AccessRepository.columns + " FROM access_token ORDER BY id DESC").toArray().map(row => this.hydrate(row));
    }

    create(input: AccessInput, digest: string, createdAt: string, expiresAt: string | null) {
        const grants = input.grants.map(grant => ({ ...grant, scopes: [...new Set(grant.scopes)] }));
        for (const grant of grants) {
            if (!this.sql.exec("SELECT id FROM space WHERE id=?", grant.spaceId).toArray().length) {
                throw new RangeError("Space not found");
            }
        }

        // The historical space_id foreign key is retained for existing checkpoint references.
        // It is not used as an authorization grant for newly issued credentials.
        const anchor = grants[0]?.spaceId ?? this.sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id LIMIT 1").one().id;
        const row = this.sql.exec<TokenRow>("INSERT INTO access_token(space_id,name,digest,scopes,grants,personal_scopes,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?) RETURNING " + AccessRepository.columns, anchor, input.name, digest, "[]", this.encodeGrants(grants, input.fullAccess), JSON.stringify([...new Set(input.personalScopes)]), createdAt, expiresAt ?? "").one();

        return this.hydrate(row);
    }

    find(digest: string, now: string) {
        const row = this.sql.exec<TokenRow>("SELECT " + AccessRepository.columns + " FROM access_token WHERE digest=? AND revoked_at IS NULL AND (expires_at='' OR expires_at>?)", digest, now).toArray()[0];
        return row ? this.hydrate(row) : null;
    }

    setFullAccess(id: number, fullAccess: boolean) {
        return this.storage.transactionSync(() => {
            const row = this.sql.exec<TokenRow>("SELECT " + AccessRepository.columns + " FROM access_token WHERE id=? AND revoked_at IS NULL AND (expires_at='' OR expires_at>?)", id, new Date().toISOString()).toArray()[0];
            if (!row) {
                throw new RangeError("Active access token not found");
            }

            const token = this.hydrate(row);
            if (token.fullAccess === fullAccess) {
                return token;
            }

            const updated = this.sql.exec<TokenRow>("UPDATE access_token SET grants=? WHERE id=? RETURNING " + AccessRepository.columns, this.encodeGrants(token.grants, fullAccess), id).one();
            return this.hydrate(updated);
        });
    }

    revoke(id: number) {
        const row = this.sql.exec<TokenRow>("UPDATE access_token SET revoked_at=COALESCE(revoked_at,?) WHERE id=? RETURNING " + AccessRepository.columns, new Date().toISOString(), id).toArray()[0];
        if (!row) {
            throw new RangeError("Access token not found");
        }

        return this.hydrate(row);
    }
}
