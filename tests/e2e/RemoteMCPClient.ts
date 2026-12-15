import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect } from "@playwright/test";

export class RemoteMCPClient {
    private readonly client = new Client({ name: "compass-scenario", version: "1.0.0" });

    constructor(private readonly url: URL, private readonly token: string) {}

    async connect() {
        const transport = new StreamableHTTPClientTransport(this.url, { requestInit: { headers: { Authorization: "Bearer " + this.token } } });
        await this.client.connect(transport);
    }

    async tools() {
        return (await this.client.listTools()).tools.map(tool => tool.name);
    }

    async call(name: string, args: Record<string, unknown> = {}) {
        const result = await this.client.callTool({ name, arguments: args });
        expect(result.isError, "Authorized MCP tool should succeed: " + name).not.toBe(true);

        const content = result.content?.find(item => item.type === "text");
        if (!content || content.type !== "text") {
            throw new Error("MCP tool did not return JSON text");
        }

        return JSON.parse(content.text);
    }

    async expectRejected(name: string, args: Record<string, unknown>, message: string) {
        const result = await this.client.callTool({ name, arguments: args });
        expect(result.isError, "MCP operation must be rejected").toBe(true);
        expect(result.content?.find(item => item.type === "text"), "MCP must report the expected rejection reason").toMatchObject({ type: "text", text: message });
    }

    async close() {
        await this.client.close();
    }
}
