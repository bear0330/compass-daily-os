import { createMcpHandler } from "agents/mcp/server";
import { CompassAPIClient, type AssistantWorkspace } from "./CompassAPIClient.ts";
import { CompassTools } from "./CompassTools.ts";

export class RemoteMCP {
    static readonly path = "/mcp";

    static async handle(request: Request, workspace: AssistantWorkspace, env: unknown, context: ExecutionContext) {
        const authorization = request.headers.get("Authorization");
        const identity = await workspace.identifyAssistant(authorization);
        if (!authorization || !identity) {
            return new Response("Authentication required", {
                status: 401,
                headers: { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" },
            });
        }

        const client = new CompassAPIClient(workspace, new URL(request.url).origin, authorization, identity);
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
}
