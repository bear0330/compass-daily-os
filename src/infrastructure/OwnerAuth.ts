import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/durable-sqlite";
import * as schema from "./AuthSchema.ts";

export interface AuthEnvironment {
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
    OWNER_EMAIL: string;
    OWNER_SETUP_TOKEN: string;
}

export class OwnerAuth {
    readonly auth;

    constructor(private readonly storage: DurableObjectStorage, private readonly env: AuthEnvironment) {
        if (!env.BETTER_AUTH_SECRET || !env.BETTER_AUTH_URL || !env.OWNER_EMAIL || !env.OWNER_SETUP_TOKEN) {
            throw new Error("Missing required owner authentication configuration");
        }

        this.auth = betterAuth({
            database: drizzleAdapter(drizzle(storage, { schema }), { provider: "sqlite", schema }),
            secret: env.BETTER_AUTH_SECRET,
            baseURL: env.BETTER_AUTH_URL,
            emailAndPassword: { enabled: true, minPasswordLength: 12 },
            advanced: { database: { generateId: "serial" } },
            rateLimit: { enabled: true, storage: "database", modelName: "rateLimit" },
        });
    }

    private async matchesSetupToken(candidate: string) {
        const encoder = new TextEncoder();
        const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
        const [actual, expected] = await Promise.all([digest(candidate), digest(this.env.OWNER_SETUP_TOKEN)]);
        let difference = 0;
        for (let index = 0; index < actual.length; index++) {
            difference |= actual[index] ^ expected[index];
        }
        return difference === 0;
    }

    async handle(request: Request): Promise<Response> {
        const path = new URL(request.url).pathname;
        const allowed = ["/api/auth/sign-in/email", "/api/auth/sign-out", "/api/auth/get-session", "/api/auth/change-password"];
        if (path === "/api/auth/sign-up/email" && request.method === "POST") {
            const token = request.headers.get("x-setup-token");
            if (!token || !await this.matchesSetupToken(token) ||
                this.storage.sql.exec("SELECT id FROM user LIMIT 1").toArray().length) {
                return Response.json({ message: "Setup unavailable" }, { status: 403 });
            }

            const input = await request.clone().json() as { email?: string };
            if (input.email?.trim().toLowerCase() !== this.env.OWNER_EMAIL.toLowerCase()) {
                return Response.json({ message: "Setup unavailable" }, { status: 403 });
            }
            return this.auth.handler(request);
        }

        if (!allowed.includes(path)) {
            return Response.json({ message: "Not found" }, { status: 404 });
        }
        return this.auth.handler(request);
    }

    async isAuthenticated(request: Request) {
        const session = await this.auth.api.getSession({ headers: request.headers });
        return session?.user.email.toLowerCase() === this.env.OWNER_EMAIL.toLowerCase();
    }
}
