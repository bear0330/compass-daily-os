import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { CompassClient } from "./CompassClient.ts";
import { CompassTools } from "./CompassTools.ts";

const tools = new CompassTools(CompassClient.fromEnvironment(process.env));
await serveStdio(() => tools.createServer());
