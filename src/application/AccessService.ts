import { accessInputSchema, AccessScopeRequirements, PersonalScopeRequirements } from "../shared/AccessContracts.ts";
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

        return this.repository.find(await AccessService.digest(match[1]), new Date().toISOString());
    }
}
