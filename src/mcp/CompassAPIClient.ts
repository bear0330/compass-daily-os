import { AccessPolicy } from "../domain/AccessPolicy.ts";
import type { AccessTokenInfo } from "../shared/AccessContracts.ts";

export type Query = Record<string, string | number | undefined>;

export interface AssistantWorkspace {
    identifyAssistant(authorization: string | null): Promise<AccessTokenInfo | null>;
    fetch(request: Request): Promise<Response>;
}

export class CompassAPIClient {
    constructor(private readonly workspace: AssistantWorkspace, private readonly origin: string, private readonly authorization: string, private readonly identity: AccessTokenInfo) {}

    canRead(resource: string) {
        return AccessPolicy.allows(this.request(resource), this.identity.spaceId, this.identity.scopes);
    }

    async read(resource: string, query: Query = {}) {
        const response = await this.workspace.fetch(this.request(resource, query));
        if (!response.ok) {
            throw new Error("Compass API returned HTTP " + response.status);
        }

        return response.json();
    }

    private request(resource: string, query: Query = {}) {
        const url = new URL("/api/v1/spaces/" + this.identity.spaceId + "/" + resource, this.origin);
        for (const [name, value] of Object.entries(query)) {
            if (value !== undefined) {
                url.searchParams.set(name, String(value));
            }
        }

        return new Request(url, { headers: { Authorization: this.authorization, Accept: "application/json" } });
    }
}
