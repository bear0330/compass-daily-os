import { AccessScope, AccessScopeRequirements, PersonalScope, PersonalScopeRequirements, type AccessTokenInfo, type AuthorizedAccess } from "../shared/AccessContracts.ts";

export class AccessPolicy {
    private static readonly paths: Record<AccessScope, RegExp[]> = {
        [AccessScope.Planning]: [/^objectives$/, /^horizon$/, /^bottlenecks$/, /^plan-versions\/\d+$/],
        [AccessScope.Execution]: [/^metrics$/, /^execution-records$/, /^action-continuations$/, /^execution-schedule$/, /^objectives\/\d+\/achievement$/],
        [AccessScope.Focus]: [/^focus-days$/, /^daily-focus\/\d{4}-\d{2}-\d{2}$/, /^checkpoints$/, /^resume-points$/, /^work-states$/, /^time-blocks\/\d{4}-\d{2}-\d{2}$/],
        [AccessScope.Journal]: [/^compasses$/, /^daily-entries(?:\/\d{4}-\d{2}-\d{2})?$/, /^compass-goals$/],
        [AccessScope.Review]: [/^period-reviews$/],
        [AccessScope.CustomFields]: [/^custom-fields$/],
        [AccessScope.ScheduleCheckpoint]: [],
        [AccessScope.PlanTime]: [],
        [AccessScope.UpdateGoal]: [],
        [AccessScope.WriteExecution]: [],
        [AccessScope.CreateLabel]: [],
    };

    /** A read is allowed by any one of its scopes. */
    private static readonly personalReads: [RegExp, PersonalScope[]][] = [
        [/^\/api\/v1\/personal\/time-plan\/\d{4}-\d{2}-\d{2}$/, [PersonalScope.TimeRead]],
        [/^\/api\/v1\/personal\/daily-summary\/\d{4}-\d{2}-\d{2}$/, [PersonalScope.StatusRead, PersonalScope.NotesRead, PersonalScope.PDCARead, PersonalScope.SuccessRead]],
        [/^\/api\/v1\/personal\/daily-focus\/\d{4}-\d{2}-\d{2}$/, [PersonalScope.FocusRead]],
        [/^\/api\/v1\/personal\/awareness-days\/\d{4}-\d{2}-\d{2}$/, [PersonalScope.AwarenessRead]],
    ];

    private static readonly personalWrites: [string, RegExp, PersonalScope][] = [
        ["PUT", /^\/api\/v1\/personal\/time-plan\/\d{4}-\d{2}-\d{2}$/, PersonalScope.TimeWrite],
        ["PUT", /^\/api\/v1\/personal\/daily-pdca\/\d{4}-\d{2}-\d{2}$/, PersonalScope.PDCAWrite],
        ["POST", /^\/api\/v1\/personal\/awareness-days\/\d{4}-\d{2}-\d{2}\/notes$/, PersonalScope.AwarenessWrite],
        ["PUT", /^\/api\/v1\/personal\/awareness-days\/\d{4}-\d{2}-\d{2}\/notes\/\d+$/, PersonalScope.AwarenessWrite],
    ];

    static authorize(request: Request, token: AccessTokenInfo): AuthorizedAccess | null {
        const path = new URL(request.url).pathname;
        const space = path.match(/^\/api\/v1\/spaces\/(\d+)\//);
        if (space) {
            const grant = token.grants.find(item => item.spaceId === Number(space[1]));
            return grant && this.allows(request, grant.spaceId, grant.scopes) ? { ...token, scopes: grant.scopes } : null;
        }

        const scopes: AccessScope[] = [];

        if (request.method === "GET") {
            const readable = path === "/api/v1/personal/authorized-spaces" ||
                this.personalReads.some(([pattern, accepted]) => pattern.test(path) && accepted.some(scope => token.personalScopes.includes(scope)));

            return readable ? { ...token, scopes } : null;
        }

        const writeScope = this.getPersonalWriteScope(request);

        return writeScope !== undefined && PersonalScopeRequirements.allows(writeScope, token.personalScopes) ? { ...token, scopes } : null;
    }

    private static getPersonalWriteScope(request: Request) {
        const path = new URL(request.url).pathname;

        return this.personalWrites.find(([method, pattern]) => method === request.method && pattern.test(path))?.[2];
    }

    static allows(request: Request, spaceId: number, scopes: AccessScope[]) {
        const prefix = "/api/v1/spaces/" + spaceId + "/";
        const path = new URL(request.url).pathname;
        if (!path.startsWith(prefix)) {
            return false;
        }

        const resource = path.slice(prefix.length);
        const writeScope = this.getWriteScope(request);
        if (writeScope !== undefined) {
            const directAction = /^objectives\/\d+\/daily-action\/\d{4}-\d{2}-\d{2}$/.test(resource);
            return AccessScopeRequirements.allows(writeScope, scopes) && (!directAction || scopes.includes(AccessScope.Planning));
        }

        if (request.method !== "GET") {
            return false;
        }

        // Review summaries include goal and execution data; grant all relevant scopes.
        if (resource === "period-reviews" && !AccessScopeRequirements.allows(AccessScope.Review, scopes)) {
            return false;
        }
        if (/^daily-comparison\/\d{4}-\d{2}-\d{2}$/.test(resource)) {
            return scopes.includes(AccessScope.Focus) && scopes.includes(AccessScope.Execution);
        }

        if (resource === "execution-schedule" && !scopes.includes(AccessScope.Planning)) {
            return false;
        }

        return scopes.some(scope => this.paths[scope].some(pattern => pattern.test(resource)));
    }

    static isAssistantWrite(request: Request) {
        return this.getWriteScope(request) !== undefined || this.getPersonalWriteScope(request) !== undefined;
    }

    private static getWriteScope(request: Request) {
        const path = new URL(request.url).pathname;

        if (request.method === "POST" && /^\/api\/v1\/spaces\/\d+\/execution-records$/.test(path)) {
            return AccessScope.WriteExecution;
        }
        if (request.method === "POST" && /^\/api\/v1\/spaces\/\d+\/labels$/.test(path)) {
            return AccessScope.CreateLabel;
        }

        if (request.method !== "PUT") {
            return undefined;
        }

        if (/^\/api\/v1\/spaces\/\d+\/execution-records\/\d+\/changes$/.test(path) ||
            /^\/api\/v1\/spaces\/\d+\/objectives\/\d+\/daily-action\/\d{4}-\d{2}-\d{2}$/.test(path)) {
            return AccessScope.WriteExecution;
        }

        if (/^\/api\/v1\/spaces\/\d+\/daily-focus\/\d{4}-\d{2}-\d{2}\/checkpoint$/.test(path)) {
            return AccessScope.ScheduleCheckpoint;
        }

        if (/^\/api\/v1\/spaces\/\d+\/time-blocks\/\d{4}-\d{2}-\d{2}$/.test(path)) {
            return AccessScope.PlanTime;
        }

        if (/^\/api\/v1\/spaces\/\d+\/(?:objectives\/\d+|bottlenecks)$/.test(path)) {
            return AccessScope.UpdateGoal;
        }

        return undefined;
    }

    static project(value: unknown, scopes: AccessScope[]): unknown {
        if (scopes.includes(AccessScope.CustomFields)) {
            return value;
        }

        if (Array.isArray(value)) {
            return value.map(item => this.project(item, scopes));
        }

        if (value !== null && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "customFields" && key !== "collectionFields").map(([key, item]) => [key, this.project(item, scopes)]));
        }

        return value;
    }
}
