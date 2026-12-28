import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";
import { Forecast } from "../../src/shared/PlanningContracts.ts";
import { LocalClock } from "../../src/web/LocalClock.ts";
import { RemoteMCPClient } from "./RemoteMCPClient.ts";

type Named = { id: number; name: string };

/** One owner's working day: signed-in data access, seeded work and connected assistants. */
export class WorkspaceScenario {
    private readonly assistants: RemoteMCPClient[] = [];
    readonly origin: string;
    readonly endpoint: URL;
    personalId = 0;
    businessId = 0;

    constructor(private readonly page: Page, private readonly request: APIRequestContext, baseURL: string, readonly date: string) {
        this.origin = new URL(baseURL).origin;
        this.endpoint = new URL("/mcp", baseURL);
    }

    async open() {
        await this.page.goto("/");
        await expect(this.page.locator(".compass-cell")).toHaveCount(9);
        await this.loadSpaces();
    }

    async loadSpaces() {
        const spaces: Named[] = await this.read("spaces");
        this.personalId = spaces.find(space => space.name === "個人")!.id;
        this.businessId = spaces.find(space => space.name === "企業")!.id;
    }

    businessPath(resource: string) {
        return "spaces/" + this.businessId + "/" + resource;
    }

    async read(resource: string) {
        const response = await this.page.request.get("/api/v1/" + resource);
        expect(response.ok(), "Owner reads " + resource).toBe(true);
        return response.json();
    }

    async write(method: "POST" | "PUT", resource: string, data: unknown) {
        const response = await this.page.request.fetch("/api/v1/" + resource, { method, headers: { Origin: this.origin }, data });
        expect(response.ok(), "Owner saves " + resource).toBe(true);
        return response.json();
    }

    async readBusinessRecords() {
        return this.read(this.businessPath("execution-records?from=" + this.date + "&to=" + this.date));
    }

    /** Checks the server's copy, because the browser also shows text it has not saved yet. */
    async expectSavedReflection(spaceId: number, content: string | RegExp) {
        await expect.poll(async () => {
            const day = await this.read("spaces/" + spaceId + "/daily-entries/" + this.date);
            return day.reflections.map((item: { content: string }) => item.content);
        }, { message: "The compass text reaches the server", timeout: 8000 }).toContainEqual(typeof content === "string" ? content : expect.stringMatching(content));
    }

    async publishDailyGoal(title: string) {
        return this.write("POST", this.businessPath("daily-objectives"), { title, date: this.date, dimensionId: null, parentId: null });
    }

    async addCompassAction(title: string, labelIds: number[] = []) {
        const [compass] = await this.read(this.businessPath("compasses"));
        return this.write("POST", this.businessPath("execution-records"), {
            date: this.date, title, content: "", completion: null, checklist: true, objectiveIds: [], labelIds, measurements: [], compassItemIds: [compass.items[0].id],
        });
    }

    /** Publishes a goal, commits to it for the day and reports its first progress. */
    async startFocusedWork(title: string, outcome: string) {
        const goal = await this.publishDailyGoal(title);
        const focus = await this.write("PUT", this.businessPath("daily-focus/" + this.date), {
            objectiveId: goal.id, outcome: title, budgetMinutes: 180, checkpointAt: null, nextAction: "", reason: "",
        });
        await this.write("POST", this.businessPath("check-ins"), {
            focusId: focus.id, outcome, blocker: "", nextAction: "", forecast: Forecast.OnTrack, effortMinutes: 25, checkpointAt: null,
        });

        return goal;
    }

    async connectAssistant(token: string) {
        const assistant = new RemoteMCPClient(this.endpoint, token);
        this.assistants.push(assistant);
        await assistant.connect();
        return assistant;
    }

    async initializeMCP(authorization?: string) {
        const response = await this.request.post(this.endpoint.href, {
            headers: { Accept: "application/json, text/event-stream", ...(authorization ? { Authorization: authorization } : {}) },
            data: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "scenario", version: "1" } } },
        });
        return response.status();
    }

    /** Calls the HTTP API with a machine credential and returns the status it was answered with. */
    async requestAsAssistant(token: string, method: "GET" | "POST" | "PUT" | "DELETE", resource: string, data?: unknown) {
        const response = await this.request.fetch("/api/v1/" + resource, { method, headers: { Authorization: "Bearer " + token, Origin: this.origin }, data });
        return response.status();
    }

    async close() {
        await Promise.all(this.assistants.map(assistant => assistant.close()));
    }
}

export enum Workday { Separate = 1, Current = 2, Upcoming = 3 }

class WorkdayAllocator {
    private static used = 0;

    /** Separate days are earlier weeks; restarted workers use their own range so a day never contains earlier data. */
    static allocate(workday: Workday, workerIndex: number) {
        if (workday === Workday.Current) {
            return LocalClock.today();
        }
        if (workday === Workday.Upcoming) {
            return PlanningCalendar.addDays(LocalClock.today(), 7);
        }

        this.used += 1;
        return PlanningCalendar.addDays(LocalClock.today(), -7 * (workerIndex * 30 + this.used));
    }
}

/** Each scenario owns its workday, so scenarios share one server without sharing daily data. */
export const test = base.extend<{ workday: Workday; scenario: WorkspaceScenario }>({
    workday: [Workday.Separate, { option: true }],
    scenario: async ({ page, request, baseURL, workday }, use, testInfo) => {
        const date = WorkdayAllocator.allocate(workday, testInfo.workerIndex);
        if (workday !== Workday.Current) {
            await page.clock.setFixedTime(new Date(date + "T09:00:00+08:00"));
        }

        const scenario = new WorkspaceScenario(page, request, baseURL!, date);
        await use(scenario);
        await scenario.close();
    },
});

export { expect };
