import { Hono, type Handler } from "hono";
import { z } from "zod";
import { AccessPolicy } from "../domain/AccessPolicy.ts";
import { AccessScope, PersonalScope } from "../shared/AccessContracts.ts";
import { APIResponses } from "./APIResponses.ts";

type RouteContract = {
    summary: string;
    response: z.ZodType;
    body?: z.ZodType;
    query?: z.ZodObject;
    status?: number;
};

enum HTTPMethod {
    GET = "GET",
    POST = "POST",
    PUT = "PUT",
    DELETE = "DELETE",
}

export class APIRoutes {
    private readonly contracts: { method: HTTPMethod; path: string; contract: RouteContract }[] = [];
    private static readonly scopes = Object.values(AccessScope).filter((value): value is AccessScope => typeof value === "number");

    constructor(private readonly router: Hono) {}

    private static schema(value: z.ZodType, input = false) {
        const { $schema, ...schema } = z.toJSONSchema(value, { io: input ? "input" : "output" });
        return schema;
    }

    private static parameters(path: string, query?: z.ZodObject) {
        const parameters = Array.from(path.matchAll(/:(\w+)/g), match => ({
            name: match[1], in: "path", required: true,
            schema: this.schema(match[1] === "date" ? APIResponses.date : APIResponses.id),
        }));
        if (query) {
            for (const [name, field] of Object.entries(query.shape as Record<string, z.ZodType>)) {
                parameters.push({ name, in: "query", required: !field.isOptional(), schema: this.schema(field) });
            }
        }
        return parameters;
    }

    private static security(method: HTTPMethod, path: string) {
        const security: Record<string, string[]>[] = [{ ownerSession: [] }, { secureOwnerSession: [] }];
        const example = path.replace(/:date\b/g, "2027-01-01").replace(/:\w+/g, "1");
        const personalScopes = Object.values(PersonalScope).filter((value): value is PersonalScope => typeof value === "number");
        const identity = { id: 1, name: "Example", legacy: false, grants: [{ spaceId: 1, scopes: this.scopes }], personalScopes, createdAt: "", expiresAt: "", revokedAt: null };

        if (AccessPolicy.authorize(new Request("https://example.invalid" + example, { method }), identity)) {
            security.push({ assistantToken: [] });
        }

        return security;
    }

    private static operation(method: HTTPMethod, path: string, contract: RouteContract) {
        const errors = Object.fromEntries([400, 401, 403, 404, 409, 422, 500].map(status => [String(status), {
            description: "Request rejected",
            content: { "application/json": { schema: { type: "object", properties: { message: { type: "string" } }, required: ["message"] } } },
        }]));
        return {
            summary: contract.summary, security: APIRoutes.security(method, path),
            parameters: APIRoutes.parameters(path, contract.query),
            ...(contract.body ? { requestBody: { required: true, content: { "application/json": { schema: APIRoutes.schema(contract.body, true) } } } } : {}),
            responses: { ...errors, [String(contract.status ?? 200)]: { description: "Success", content: { "application/json": { schema: APIRoutes.schema(contract.response) } } } },
        };
    }

    private register(method: HTTPMethod, path: string, contract: RouteContract, handler: Handler) {
        this.contracts.push({ method, path, contract });
        this.router.on(method, path, handler);
    }

    get(path: string, contract: RouteContract, handler: Handler) {
        this.register(HTTPMethod.GET, path, contract, handler);
    }

    post(path: string, contract: RouteContract, handler: Handler) {
        this.register(HTTPMethod.POST, path, contract, handler);
    }

    put(path: string, contract: RouteContract, handler: Handler) {
        this.register(HTTPMethod.PUT, path, contract, handler);
    }

    delete(path: string, contract: RouteContract, handler: Handler) {
        this.register(HTTPMethod.DELETE, path, contract, handler);
    }

    document() {
        const paths: Record<string, Record<string, unknown>> = {};
        for (const { method, path, contract } of this.contracts) {
            const normalized = path.replace(/:(\w+)/g, "{$1}");
            const operations = paths[normalized] ??= {};
            operations[method.toLowerCase()] = APIRoutes.operation(method, path, contract);
        }

        return {
            openapi: "3.1.0",
            info: { title: "Compass Daily OS", version: "1.0.0", description: "Private workspace API. Assistant tokens are limited to explicitly granted personal and per-space scopes." },
            servers: [{ url: "/" }],
            paths,
            components: { securitySchemes: {
                ownerSession: { type: "apiKey", in: "cookie", name: "better-auth.session_token" },
                secureOwnerSession: { type: "apiKey", in: "cookie", name: "__Secure-better-auth.session_token" },
                assistantToken: { type: "http", scheme: "bearer", description: "Revocable machine credential with explicit permissions." },
            } },
        };
    }
}
