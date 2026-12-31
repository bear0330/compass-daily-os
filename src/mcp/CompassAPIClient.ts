import type { ExecutionInput, ExecutionUpdate } from "../shared/ExecutionContracts.ts";
import type { PersonalPDCAUpdate } from "../shared/PersonalDailyContracts.ts";
import type { AwarenessContent, AwarenessUpdate } from "../shared/AwarenessContracts.ts";
import type { GoalUpdate, LabelInput } from "../shared/PlanningContracts.ts";
import type { BottleneckUpdate } from "../shared/BottleneckContracts.ts";
import type { TimePlanUpdate, PersonalTimePlanUpdate } from "../shared/TimeBlockContracts.ts";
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

    canAccess(resource: string, method: "GET" | "PUT" | "POST" = "GET") {
        return this.identity.grants.some(grant => AccessPolicy.authorize(this.request(resource, {}, method, undefined, grant.spaceId), this.identity) !== null);
    }

    canAccessPersonal(resource: string, method: "GET" | "PUT" | "POST" = "GET") {
        return AccessPolicy.authorize(this.personalRequest(resource, method), this.identity) !== null;
    }

    readPersonal(resource: string) {
        return this.send(this.personalRequest(resource));
    }

    updatePersonalPlan(date: string, input: PersonalTimePlanUpdate) {
        return this.send(this.personalRequest("time-plan/" + date, "PUT", input));
    }

    updatePersonalPDCA(date: string, input: PersonalPDCAUpdate) {
        return this.send(this.personalRequest("daily-pdca/" + date, "PUT", input));
    }

    createAwarenessNote(date: string, input: AwarenessContent) {
        return this.send(this.personalRequest("awareness-days/" + date + "/notes", "POST", input));
    }

    updateAwarenessNote(date: string, id: number, input: AwarenessUpdate) {
        return this.send(this.personalRequest("awareness-days/" + date + "/notes/" + id, "PUT", input));
    }

    read(resource: string, query: Query = {}, spaceId?: number) {
        return this.send(this.request(resource, query, "GET", undefined, spaceId));
    }

    updateGoal(objectiveId: number, input: GoalUpdate, spaceId?: number) {
        return this.send(this.request("objectives/" + objectiveId, {}, "PUT", input, spaceId));
    }

    saveBottleneck(input: BottleneckUpdate, spaceId?: number) {
        return this.send(this.request("bottlenecks", {}, "PUT", input, spaceId));
    }

    createLabel(input: LabelInput, spaceId?: number) {
        return this.send(this.request("labels", {}, "POST", input, spaceId));
    }

    scheduleCheckpoint(date: string, input: CheckpointScheduleInput, spaceId?: number) {
        return this.send(this.request("daily-focus/" + date + "/checkpoint", {}, "PUT", input, spaceId));
    }

    updateTimePlan(date: string, input: TimePlanUpdate, spaceId?: number) {
        return this.send(this.request("time-blocks/" + date, {}, "PUT", input, spaceId));
    }

    ensureDirectAction(objectiveId: number, date: string, spaceId?: number) {
        return this.send(this.request("objectives/" + objectiveId + "/daily-action/" + date, {}, "PUT", undefined, spaceId));
    }

    createExecution(input: ExecutionInput, spaceId?: number) {
        return this.send(this.request("execution-records", {}, "POST", input, spaceId));
    }

    updateExecution(id: number, input: ExecutionUpdate, spaceId?: number) {
        return this.send(this.request("execution-records/" + id + "/changes", {}, "PUT", input, spaceId));
    }

    private async send(request: Request) {
        const response = await this.workspace.fetch(request);
        if (!response.ok) {
            throw new Error("Compass API returned HTTP " + response.status);
        }

        return response.json();
    }

    private request(resource: string, query: Query = {}, method: "GET" | "PUT" | "POST" = "GET", body?: CheckpointScheduleInput | TimePlanUpdate | GoalUpdate | BottleneckUpdate | LabelInput | ExecutionInput | ExecutionUpdate, spaceId?: number) {
        const selected = spaceId ?? (this.identity.grants.length === 1 ? this.identity.grants[0].spaceId : undefined);
        if (selected === undefined) {
            throw new Error("Specify spaceId for a multi-space credential");
        }

        return this.buildRequest("/api/v1/spaces/" + selected + "/" + resource, query, method, body);
    }

    private personalRequest(resource: string, method: "GET" | "PUT" | "POST" = "GET", body?: PersonalTimePlanUpdate | PersonalPDCAUpdate | AwarenessContent | AwarenessUpdate) {
        return this.buildRequest("/api/v1/personal/" + resource, {}, method, body);
    }

    private buildRequest(path: string, query: Query, method: "GET" | "PUT" | "POST", body?: unknown) {
        const url = new URL(path, this.origin);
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
