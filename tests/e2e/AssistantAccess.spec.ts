import { test, expect } from "./WorkspaceScenario.ts";
import { SettingsPage } from "./BrowserPages.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test("Owner grants a read-only assistant access to one space", async ({ page, request, scenario }) => {
    const settings = new SettingsPage(page);
    expect(await scenario.initializeMCP(), "MCP must reject anonymous initialization").toBe(401);
    expect(await scenario.initializeMCP("Bearer compass_" + "0".repeat(64)), "Invalid MCP credentials must be rejected").toBe(401);

    await settings.open("外部助理");
    await settings.verifyPermissionSelection();
    const token = await settings.issueAssistantToken("Read-only assistant", "企業");
    const assistant = await scenario.connectAssistant(token);

    const tools = await assistant.tools();
    expect(tools, "Planning and execution tools should be discoverable").toContain("compass_daily_focus");
    for (const hidden of ["compass_daily_entry", "compass_create_execution_record", "compass_update_execution_record", "compass_schedule_checkpoint", "compass_update_time_plan", "compass_create_label"]) {
        expect(tools, "Unapproved tools must not be exposed").not.toContain(hidden);
    }

    for (const resource of ["daily-entries", "time-blocks", "daily-comparison"]) {
        expect(await scenario.requestAsAssistant(token, "GET", "personal/" + resource + "/" + scenario.date), "Single-space tokens cannot read personal resources").toBe(401);
    }
    expect(await scenario.requestAsAssistant(token, "GET", "spaces/" + scenario.personalId + "/objectives"), "Assistant cannot read another space").toBe(401);

    const checkpoint = { focusId: 1, expectedCheckpointId: null, dueAt: new Date(Date.now() + 3600000).toISOString(), reason: "Follow up" };
    expect(await scenario.requestAsAssistant(token, "PUT", scenario.businessPath("daily-focus/" + scenario.date + "/checkpoint"), checkpoint), "Read-only credentials must not schedule checkpoints through HTTP").toBe(401);

    const internal = await request.get("/internal/assistant-identity", { headers: { Authorization: "Bearer " + token } });
    expect(internal.headers()["content-type"] ?? "", "Internal identity endpoint must not expose JSON through public Worker").not.toContain("application/json");
});

test("Owner temporarily gives a PDCA assistant full access", async ({ page, scenario }) => {
    const settings = new SettingsPage(page);
    const name = "PDCA assistant";
    const { date } = scenario;
    const dayPath = "personal/daily-entries/" + date;
    const day = await scenario.read(dayPath);
    await scenario.write("PUT", dayPath, { expectedRevision: day.revision, value: { ...day.value, weather: "晴朗" }, resolveMigration: false });

    const token = await settings.issueMultiSpaceToken(name, [], ["每日 PDCA"]);
    const assistant = await scenario.connectAssistant(token);
    const changed = { phase: 3, content: "Review results and adjust tomorrow's plan" };
    expect(await assistant.tools(), "Read-only PDCA grant excludes the writer").not.toContain("compass_update_personal_pdca");
    expect(await scenario.requestAsAssistant(token, "PUT", "personal/daily-pdca/" + date, { expectedRevision: 0, changes: [changed] }), "Read-only PDCA token cannot write directly").toBe(401);

    await settings.setFullAssistantAccess(name, true);
    expect(await assistant.tools(), "Existing credential discovers newly granted tools").toContain("compass_update_personal_pdca");

    const before = await assistant.call("compass_personal_daily_summary", { date });
    const updated = await assistant.call("compass_update_personal_pdca", { date, expectedRevision: before.revision, changes: [changed] });
    expect(updated.pdca, "Only the requested PDCA phase is replaced").toEqual(before.value.pdca.map((item: { phase: number }) => item.phase === changed.phase ? changed : item));
    await assistant.expectRejected("compass_update_personal_pdca", { date, expectedRevision: before.revision, changes: [changed] }, "Compass API returned HTTP 409");

    const persisted = await scenario.read(dayPath);
    expect(persisted.value.pdca, "Owner reads saved PDCA").toEqual(updated.pdca);
    expect(persisted.value.weather, "Unrelated personal fields remain unchanged").toBe("晴朗");

    expect(await scenario.requestAsAssistant(token, "GET", "access-tokens"), "Full access cannot manage credentials").toBe(401);
    expect(await scenario.requestAsAssistant(token, "GET", dayPath), "Full access cannot read owner-only migration sources").toBe(401);

    await settings.setFullAssistantAccess(name, false);
    expect(await assistant.tools(), "Removing full access restores original limited scopes").not.toContain("compass_update_personal_pdca");
    expect(await scenario.requestAsAssistant(token, "PUT", "personal/daily-pdca/" + date, { expectedRevision: updated.revision, changes: [changed] }), "Removing full access also revokes API write permission").toBe(401);
    expect((await assistant.call("compass_personal_daily_summary", { date })).value.pdca, "Original token remains valid and can read PDCA").toEqual(updated.pdca);
});

test("Trusted full-access assistant reaches spaces created later", async ({ page, scenario }) => {
    const settings = new SettingsPage(page);
    const token = await settings.issueMultiSpaceToken("Trusted full assistant", [], [], true, true);
    const assistant = await scenario.connectAssistant(token);
    const spaceName = "Volunteer projects";
    expect(await assistant.tools(), "New full-access token exposes PDCA writes").toContain("compass_update_personal_pdca");

    await settings.createSpace(spaceName);
    expect((await assistant.call("compass_spaces")).map((space: { name: string }) => space.name), "Existing full token sees a newly created space").toContain(spaceName);
});

test("Owner decides which assistants may see the six-times book", async ({ page, scenario }) => {
    const settings = new SettingsPage(page);
    const { date } = scenario;
    const dayPath = "personal/awareness-days/" + date;
    const noteTools = ["compass_create_awareness_note", "compass_update_awareness_note"];
    const content = { minuteOfDay: 640, themeId: null, positive: "", negative: "Impatient in a meeting", todo: "", todoDone: false, isBest: false, isImprovement: false, nextTime: "" };
    const note = await scenario.write("POST", dayPath + "/notes", content);

    const excludedToken = await settings.issueMultiSpaceToken("Diary-only assistant", [], ["每日 PDCA", "成功日記"]);
    const excluded = await scenario.connectAssistant(excludedToken);
    const visible = await excluded.tools();
    for (const tool of ["compass_awareness_day", ...noteTools]) {
        expect(visible, "PDCA permission does not reveal the six-times book").not.toContain(tool);
    }
    expect(JSON.stringify(await excluded.call("compass_personal_daily_summary", { date })), "Private thoughts do not leak through the daily summary").not.toContain(content.negative);
    expect(await scenario.requestAsAssistant(excludedToken, "GET", dayPath), "The API refuses the same assistant").toBe(401);

    const readerToken = await settings.issueMultiSpaceToken("Awareness reader", [], ["六時書"]);
    const reader = await scenario.connectAssistant(readerToken);
    expect((await reader.call("compass_awareness_day", { date })).notes).toEqual([note]);
    expect(await reader.tools(), "Reading does not include writing").not.toContain(noteTools[0]);
    expect(await scenario.requestAsAssistant(readerToken, "POST", dayPath + "/notes", content), "A reader cannot record through the API").toBe(401);

    const trustedToken = await settings.issueMultiSpaceToken("Trusted awareness assistant", [], [], false, true);
    const trusted = await scenario.connectAssistant(trustedToken);
    const updated = await trusted.call("compass_update_awareness_note", { date, noteId: note.id, expected: content, value: { ...content, todo: "Listen until the end" } });
    expect(updated, "Full access includes the six-times book").toEqual({ ...note, todo: "Listen until the end" });
    await trusted.expectRejected("compass_update_awareness_note", { date, noteId: note.id, expected: content, value: content }, "Compass API returned HTTP 409");
    expect(await scenario.requestAsAssistant(trustedToken, "DELETE", dayPath + "/notes/" + note.id), "Only the owner removes notes").toBe(401);
});
