import type { Compass, CompassInput, DailyEntry, DailyInput } from "../shared/Contracts.ts";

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

    listCompasses() {
        return this.request<Compass[]>("/api/v1/compasses");
    }

    updateCompass(id: number, input: CompassInput) {
        return this.request<Compass>("/api/v1/compasses/" + id, "PUT", input);
    }

    readDaily(date: string) {
        return this.request<DailyEntry>("/api/v1/daily-entries/" + date);
    }

    saveDaily(date: string, value: DailyInput) {
        return this.request<DailyEntry>("/api/v1/daily-entries/" + date, "PUT", value);
    }

    listDaily(from: string, to: string) {
        return this.request<{ id: number; date: string }[]>("/api/v1/daily-entries?" + new URLSearchParams({ from, to, limit: "366" }));
    }
}
