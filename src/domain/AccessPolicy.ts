import { AccessScope } from "../shared/AccessContracts.ts";

export class AccessPolicy {
    private static readonly paths: Record<AccessScope, RegExp[]> = {
        [AccessScope.Planning]: [/^objectives$/, /^plan-versions\/\d+$/],
        [AccessScope.Execution]: [/^metrics$/, /^execution-records$/, /^action-continuations$/, /^execution-schedule$/, /^objectives\/\d+\/achievement$/],
        [AccessScope.Focus]: [/^daily-focus\/\d{4}-\d{2}-\d{2}$/, /^checkpoints$/, /^resume-points$/, /^work-states$/, /^time-blocks\/\d{4}-\d{2}-\d{2}$/],
        [AccessScope.Journal]: [/^compasses$/, /^daily-entries(?:\/\d{4}-\d{2}-\d{2})?$/, /^compass-goals$/],
        [AccessScope.Review]: [/^period-reviews$/],
        [AccessScope.CustomFields]: [/^custom-fields$/],
    };

    static allows(request: Request, spaceId: number, scopes: AccessScope[]) {
        if (request.method !== "GET") {
            return false;
        }

        const prefix = "/api/v1/spaces/" + spaceId + "/";
        const path = new URL(request.url).pathname;
        if (!path.startsWith(prefix)) {
            return false;
        }

        const resource = path.slice(prefix.length);
        // Review summaries include goal and execution data; grant all relevant scopes.
        if (resource === "period-reviews" && ![AccessScope.Planning, AccessScope.Execution, AccessScope.Review].every(scope => scopes.includes(scope))) {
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
