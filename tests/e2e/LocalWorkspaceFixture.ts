import { expect, type APIRequestContext } from "@playwright/test";

export class LocalWorkspaceFixture {
    private static readonly origin = "http://localhost:8788";
    private static readonly namespaces = LocalWorkspaceFixture.origin + "/cdn-cgi/local/explorer/api/workers/durable_objects/namespaces";

    constructor(private readonly request: APIRequestContext) {}

    async addDailySource(date: string, spaceId: number) {
        const response = await this.request.get(LocalWorkspaceFixture.namespaces);
        expect(response.ok(), "Local Explorer can discover the isolated test workspace").toBe(true);
        const { result } = await response.json() as { result: { id: string; class: string; use_sqlite: boolean }[] };
        const namespaces = result.filter(item => item.class === "Workspace" && item.use_sqlite);
        expect(namespaces, "Use the local SQLite workspace only").toHaveLength(1);

        const endpoint = LocalWorkspaceFixture.namespaces + "/" + encodeURIComponent(namespaces[0].id) + "/query";
        const sql = "INSERT INTO personal_daily_source(personal_daily_id,source_entry_id,space_id,space_name,content) SELECT p.id,d.id,s.id,s.name,p.content FROM personal_daily p JOIN daily_entry d ON d.date=p.date JOIN space s ON s.id=d.space_id WHERE p.date=? AND d.space_id=?";
        const inserted = await this.request.post(endpoint, { data: { durable_object_name: "owner", queries: [{ sql, params: [date, spaceId] }] } });
        expect(inserted.ok(), "Seed a resolved source in the real local database").toBe(true);
        expect((await inserted.json()).success).toBe(true);
    }
}
