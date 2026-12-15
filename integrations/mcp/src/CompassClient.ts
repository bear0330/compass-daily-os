import { z } from "zod";

const configSchema = z.object({
    COMPASS_BASE_URL: z.url({ protocol: /^https$/ }),
    COMPASS_API_TOKEN: z.string().regex(/^compass_[a-f0-9]{64}$/),
    COMPASS_SPACE_ID: z.coerce.number().int().positive(),
});

type ClientConfig = z.infer<typeof configSchema>;
type Query = Record<string, string | number | undefined>;

export class CompassClient {
    private readonly baseURL: URL;

    constructor(private readonly config: ClientConfig) {
        this.baseURL = new URL(config.COMPASS_BASE_URL);
        if (this.baseURL.username || this.baseURL.password || this.baseURL.pathname !== "/" || this.baseURL.search || this.baseURL.hash) {
            throw new Error("COMPASS_BASE_URL must be an HTTPS origin");
        }
    }

    static fromEnvironment(environment: NodeJS.ProcessEnv) {
        return new CompassClient(configSchema.parse(environment));
    }

    async read(resource: string, query: Query = {}) {
        const URLValue = new URL("/api/v1/spaces/" + this.config.COMPASS_SPACE_ID + "/" + resource, this.baseURL);
        for (const [name, value] of Object.entries(query)) {
            if (value !== undefined) {
                URLValue.searchParams.set(name, String(value));
            }
        }

        const response = await fetch(URLValue, {
            method: "GET",
            headers: { Authorization: "Bearer " + this.config.COMPASS_API_TOKEN, Accept: "application/json" },
            redirect: "error",
            signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
            throw new Error("Compass API returned HTTP " + response.status);
        }

        return response.json();
    }
}
