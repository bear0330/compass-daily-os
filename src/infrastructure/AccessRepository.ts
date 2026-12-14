import type { AccessTokenInfo, AccessScope, AccessInput } from "../shared/AccessContracts.ts";

type TokenRow = Omit<AccessTokenInfo, "scopes"> & { scopes: string };

export class AccessRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private static readonly columns = "id,space_id AS spaceId,name,scopes,created_at AS createdAt,expires_at AS expiresAt,revoked_at AS revokedAt";

    private hydrate(row: TokenRow): AccessTokenInfo {
        return { ...row, scopes: JSON.parse(row.scopes) as AccessScope[] };
    }

    list() {
        return this.sql.exec<TokenRow>("SELECT " + AccessRepository.columns + " FROM access_token ORDER BY id DESC").toArray().map(row => this.hydrate(row));
    }

    create(input: AccessInput, digest: string, createdAt: string, expiresAt: string) {
        const row = this.sql.exec<TokenRow>("INSERT INTO access_token(space_id,name,digest,scopes,created_at,expires_at) VALUES (?,?,?,?,?,?) RETURNING " + AccessRepository.columns, input.spaceId, input.name, digest, JSON.stringify([...new Set(input.scopes)]), createdAt, expiresAt).one();
        return this.hydrate(row);
    }

    find(digest: string, now: string) {
        const row = this.sql.exec<TokenRow>("SELECT " + AccessRepository.columns + " FROM access_token WHERE digest=? AND revoked_at IS NULL AND expires_at>?", digest, now).toArray()[0];
        return row ? this.hydrate(row) : null;
    }

    revoke(id: number) {
        const row = this.sql.exec<TokenRow>("UPDATE access_token SET revoked_at=COALESCE(revoked_at,?) WHERE id=? RETURNING " + AccessRepository.columns, new Date().toISOString(), id).toArray()[0];
        if (!row) {
            throw new RangeError("Access token not found");
        }
        return this.hydrate(row);
    }
}
