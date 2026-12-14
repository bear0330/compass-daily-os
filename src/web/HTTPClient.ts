import type { Compass, CompassInput, DailyEntry, DailyInput } from "../shared/Contracts.ts";

import type { Space, PlanningState, DraftInput, GoalSnapshot, Dimension, Label, Focus, FocusInput, CheckIn, CheckInInput } from "../shared/PlanningContracts.ts";

export class HTTPError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

export class HTTPClient {
    private async request<T>(path: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<T> {
        const response = await fetch(path, {
            method,
            credentials: "same-origin",
            headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await response.json();
        if (!response.ok) {
            throw new HTTPError(response.status, data.message ?? "Request failed");
        }
        return data as T;
    }

    session() {
        return this.request<{ user?: { email: string } } | null>("/api/auth/get-session");
    }

    signIn(email: string, password: string) {
        return this.request("/api/auth/sign-in/email", "POST", { email, password });
    }

    setUp(email: string, password: string, token: string) {
        return this.request("/api/auth/sign-up/email", "POST", { name: "Owner", email, password }, { "x-setup-token": token });
    }

    signOut() {
        return this.request("/api/auth/sign-out", "POST", {});
    }

    changePassword(currentPassword: string, newPassword: string) {
        return this.request("/api/auth/change-password", "POST", { currentPassword, newPassword, revokeOtherSessions: true });
    }

    listCompasses(spaceId: number) {
        return this.request<Compass[]>(this.spacePath(spaceId, "compasses"));
    }

    updateCompass(spaceId: number, id: number, input: CompassInput) {
        return this.request<Compass>(this.spacePath(spaceId, "compasses/" + id), "PUT", input);
    }

    readDaily(spaceId: number, date: string) {
        return this.request<DailyEntry>(this.spacePath(spaceId, "daily-entries/" + date));
    }

    saveDaily(spaceId: number, date: string, value: DailyInput) {
        return this.request<DailyEntry>(this.spacePath(spaceId, "daily-entries/" + date), "PUT", value);
    }

    listDaily(spaceId: number, from: string, to: string) {
        return this.request<{ id: number; date: string }[]>(this.spacePath(spaceId, "daily-entries") + "?" + new URLSearchParams({ from, to, limit: "366" }));
    }
    listSpaces() {
        return this.request<Space[]>("/api/v1/spaces");
    }

    createSpace(name: string, sourceDimensionId: number | null) {
        return this.request<Space>("/api/v1/spaces", "POST", { name, sourceDimensionId });
    }

    readPlanning(spaceId: number, draft = true) {
        return this.request<PlanningState>(this.spacePath(spaceId, draft ? "planning-draft" : "objectives"));
    }

    savePlanning(spaceId: number, value: DraftInput, publish: boolean) {
        return this.request<PlanningState>(this.spacePath(spaceId, publish ? "planning-publications" : "planning-draft"), publish ? "POST" : "PUT", value);
    }

    allocateGoal(spaceId: number) {
        return this.request<{ id: number }>(this.spacePath(spaceId, "objectives"), "POST", {});
    }

    readVersion(spaceId: number, id: number) {
        return this.request<GoalSnapshot[]>(this.spacePath(spaceId, "plan-versions/" + id));
    }

    saveDimension(spaceId: number, name: string, id?: number) {
        return this.request<Dimension>(this.spacePath(spaceId, "dimensions" + (id ? "/" + id : "")), id ? "PUT" : "POST", { name });
    }

    saveLabel(spaceId: number, name: string, color: string, id?: number) {
        return this.request<Label>(this.spacePath(spaceId, "labels" + (id ? "/" + id : "")), id ? "PUT" : "POST", { name, color });
    }

    spacePath(spaceId: number, resource: string) {
        return "/api/v1/spaces/" + spaceId + "/" + resource;
    }
    readFocus(spaceId: number, date: string) {
        return this.request<{ focus: Focus | null; checkIns: CheckIn[] }>(this.spacePath(spaceId, "daily-focus/" + date));
    }

    saveFocus(spaceId: number, date: string, input: FocusInput) {
        return this.request<Focus>(this.spacePath(spaceId, "daily-focus/" + date), "PUT", input);
    }

    createCheckIn(spaceId: number, input: CheckInInput) {
        return this.request<CheckIn>(this.spacePath(spaceId, "check-ins"), "POST", input);
    }
}
