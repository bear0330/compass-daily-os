import { accessInputSchema, fullAccessUpdateSchema, AccessScope, AccessScopeRequirements, PersonalScope, PersonalScopeRequirements } from "../shared/AccessContracts.ts";
import { AccessPolicy } from "../domain/AccessPolicy.ts";
import { AccessRepository } from "../infrastructure/AccessRepository.ts";

export class AccessService {
    constructor(private readonly repository: AccessRepository) {}

    private static async digest(token: string) {
        const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
        return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    }

    list() {
        return this.repository.list();
    }

    async create(value: unknown) {
        const input = accessInputSchema.parse(value);

        if (input.grants.some(grant => !AccessScopeRequirements.isValid(grant.scopes)) || !PersonalScopeRequirements.isValid(input.personalScopes)) {
            throw new RangeError("Required access scopes are missing");
        }

        const token = "compass_" + Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");

        const now = new Date();
        const expiresAt = input.validDays === null ? null : new Date(now.getTime() + input.validDays * 86400000).toISOString();
        const info = this.repository.create(input, await AccessService.digest(token), now.toISOString(), expiresAt);

        return { ...info, token };
    }

    setFullAccess(id: number, value: unknown) {
        return this.repository.setFullAccess(id, fullAccessUpdateSchema.parse(value).fullAccess);
    }

    revoke(id: number) {
        return this.repository.revoke(id);
    }

    async authorize(request: Request) {
        const info = await this.identify(request.headers.get("Authorization"));
        return info === null ? null : AccessPolicy.authorize(request, info);
    }

    async identify(header: string | null) {
        const match = header?.match(/^Bearer (compass_[a-f0-9]{64})$/);
        if (!match) {
            return null;
        }

        const token = this.repository.find(await AccessService.digest(match[1]), new Date().toISOString());
        if (!token?.fullAccess) {
            return token;
        }

        const scopes = Object.values(AccessScope).filter((scope): scope is AccessScope => typeof scope === "number");
        const personalScopes = Object.values(PersonalScope).filter((scope): scope is PersonalScope => typeof scope === "number");

        const grants = this.repository.listSpaceIds().map(spaceId => ({ spaceId, scopes }));

        return { ...token, grants, personalScopes };
    }
}
