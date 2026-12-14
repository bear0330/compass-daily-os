import { AccessScope } from "../shared/AccessContracts.ts";

export class AccessPolicy {
    private static readonly paths: Record<AccessScope, RegExp[]> = {
        [AccessScope.Planning]: [/^objectives$/, /^plan-versions\/\d+$/],
        [AccessScope.Execution]: [/^metrics$/, /^execution-records$/, /^execution-schedule$/, /^objectives\/\d+\/achievement$/],
        [AccessScope.Focus]: [/^daily-focus\/\d{4}-\d{2}-\d{2}$/, /^checkpoints$/, /^resume-points$/],
        [AccessScope.Journal]: [/^compasses$/, /^daily-entries(?:\/\d{4}-\d{2}-\d{2})?$/, /^compass-goals$/],
        [AccessScope.Review]: [/^period-reviews$/],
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
        return scopes.some(scope => this.paths[scope].some(pattern => pattern.test(resource)));
    }
}
