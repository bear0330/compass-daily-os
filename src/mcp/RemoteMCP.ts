import { createMcpHandler } from "agents/mcp/server";
import { CompassAPIClient, type AssistantWorkspace } from "./CompassAPIClient.ts";
import { CompassTools } from "./CompassTools.ts";

export class RemoteMCP {
    static readonly path = "/mcp";

    static async handle(request: Request, workspace: AssistantWorkspace, env: unknown, context: ExecutionContext) {
        const authorization = request.headers.get("Authorization");
        if (!authorization) {
            return this.unauthorized();
        }

        const client = await CompassAPIClient.authenticate(workspace, new URL(request.url).origin, authorization);
        if (!client) {
            return this.unauthorized();
        }

        const handler = createMcpHandler(() => new CompassTools(client).createServer(), {
            route: this.path,
            corsOptions: false,
            responseMode: "json",
        });
        const response = await handler(request, env, context);

        const result = new Response(response.body, response);
        result.headers.set("Cache-Control", "no-store");
        return result;
    }

    private static unauthorized() {
        return new Response("Authentication required", {
            status: 401,
            headers: { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" },
        });
    }
}
