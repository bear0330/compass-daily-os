import type { GoalUpdate } from "../shared/PlanningContracts.ts";
import type { TimePlanUpdate } from "../shared/TimeBlockContracts.ts";
import type { CheckpointScheduleInput } from "../shared/FocusContracts.ts";
import { AccessPolicy } from "../domain/AccessPolicy.ts";
import type { AccessTokenInfo } from "../shared/AccessContracts.ts";

export type Query = Record<string, string | number | undefined>;

export interface AssistantWorkspace {
    fetch(request: Request): Promise<Response>;
}

export class CompassAPIClient {
    constructor(private readonly workspace: AssistantWorkspace, private readonly origin: string, private readonly authorization: string, private readonly identity: AccessTokenInfo) {}

    static async authenticate(workspace: AssistantWorkspace, origin: string, authorization: string) {
        const request = new Request(new URL("/internal/assistant-identity", origin), { headers: { Authorization: authorization } });
        const response = await workspace.fetch(request);
        if (response.status === 401) {
            return null;
        }
        if (!response.ok) {
            throw new Error("Assistant authentication failed: HTTP " + response.status);
        }

        const identity = await response.json() as AccessTokenInfo;
        return new CompassAPIClient(workspace, origin, authorization, identity);
    }

    canAccess(resource: string, method: "GET" | "PUT" = "GET") {
        return AccessPolicy.allows(this.request(resource, {}, method), this.identity.spaceId, this.identity.scopes);
    }

    read(resource: string, query: Query = {}) {
        return this.send(this.request(resource, query));
    }

    updateGoal(objectiveId: number, input: GoalUpdate) {
        return this.send(this.request("objectives/" + objectiveId, {}, "PUT", input));
    }

    scheduleCheckpoint(date: string, input: CheckpointScheduleInput) {
        return this.send(this.request("daily-focus/" + date + "/checkpoint", {}, "PUT", input));
    }

    updateTimePlan(date: string, input: TimePlanUpdate) {
        return this.send(this.request("time-blocks/" + date, {}, "PUT", input));
    }

    private async send(request: Request) {
        const response = await this.workspace.fetch(request);
        if (!response.ok) {
            throw new Error("Compass API returned HTTP " + response.status);
        }

        return response.json();
    }

    private request(resource: string, query: Query = {}, method: "GET" | "PUT" = "GET", body?: CheckpointScheduleInput | TimePlanUpdate | GoalUpdate) {
        const url = new URL("/api/v1/spaces/" + this.identity.spaceId + "/" + resource, this.origin);
        for (const [name, value] of Object.entries(query)) {
            if (value !== undefined) {
                url.searchParams.set(name, String(value));
            }
        }

        const headers = new Headers({ Authorization: this.authorization, Accept: "application/json" });
        if (body !== undefined) {
            headers.set("Content-Type", "application/json");
        }

        return new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    }
}
