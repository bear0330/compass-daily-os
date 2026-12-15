import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CompassClient } from "./CompassClient.ts";

export enum ReviewPeriod {
    Day = 1,
    Week = 2,
    Month = 3,
    Quarter = 4,
    Year = 5,
}

const date = z.iso.date();
const id = z.number().int().positive();
const dateInput = z.object({ date });
const range = z.object({ from: date, to: date }).refine(value => value.from <= value.to && Date.parse(value.to) - Date.parse(value.from) <= 366 * 86400000, "Select an ordered date range of at most 367 days");
const empty = z.object({});

export class CompassTools {
    constructor(private readonly client: CompassClient) {}

    private async read(resource: string, query?: Record<string, string | number | undefined>) {
        try {
            const data = await this.client.read(resource, query);
            return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
        } catch (error) {
            // Avoid writing credentials, request headers, or private response bodies to logs.
            console.error("Compass read failed", error instanceof Error ? error.name : "Unknown error");
            const message = error instanceof Error && /^Compass API returned HTTP \d{3}$/.test(error.message)
                ? error.message : "Compass API request failed";
            return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
    }

    createServer() {
        const server = new McpServer({ name: "compass-daily-os", version: "0.1.0" });
        const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

        server.registerTool("compass_objectives", { description: "Read the current published goals, labels, dates, parent links and available version IDs.", inputSchema: empty, annotations },
            () => this.read("objectives"));
        server.registerTool("compass_plan_version", { description: "Read an immutable published planning collection version.", inputSchema: z.object({ versionId: id }), annotations },
            ({ versionId }) => this.read("plan-versions/" + versionId));
        server.registerTool("compass_daily_focus", { description: "Read a date's core goal, time budget, check-in history, progress and next check time.", inputSchema: dateInput, annotations },
            ({ date }) => this.read("daily-focus/" + date));
        server.registerTool("compass_time_blocks", { description: "Read planned PDCA P time blocks for a date, expressed in Taipei local minutes after midnight. Plans do not imply actual execution.", inputSchema: dateInput, annotations },
            ({ date }) => this.read("time-blocks/" + date));
        server.registerTool("compass_daily_comparison", { description: "Read PDCA D: planned time blocks versus recorded daily effort, completion, check-ins, unmatched work and pending action recovery context. Requires focus and execution scopes.", inputSchema: dateInput, annotations },
            ({ date }) => this.read("daily-comparison/" + date));
        server.registerTool("compass_checkpoints", { description: "Read checkpoints in an inclusive business date range, including status and due times.", inputSchema: range, annotations },
            input => this.read("checkpoints", input));
        server.registerTool("compass_action_continuations", { description: "Read unfinished actions available to continue from an earlier business date; sourceDate must precede date.", inputSchema: z.object({ date, sourceDate: date }), annotations },
            ({ date, sourceDate }) => this.read("action-continuations", { date, source_date: sourceDate }));
        server.registerTool("compass_work_states", { description: "Read current parallel work states, or state history for one objective ID.", inputSchema: z.object({ objectiveId: id.optional() }), annotations },
            ({ objectiveId }) => this.read("work-states", { objective_id: objectiveId }));
        server.registerTool("compass_resume_points", { description: "Read saved recovery points, next actions and resumed timestamps.", inputSchema: empty, annotations },
            () => this.read("resume-points"));
        server.registerTool("compass_execution_records", { description: "Read actual execution events in an inclusive date range, optionally filtered by goal ID.", inputSchema: range.safeExtend({ objectiveId: id.optional() }), annotations },
            ({ objectiveId, ...dates }) => this.read("execution-records", { ...dates, objective_id: objectiveId }));
        server.registerTool("compass_metrics", { description: "Read shared measurement definitions and units.", inputSchema: empty, annotations },
            () => this.read("metrics"));
        server.registerTool("compass_schedule", { description: "Read planned execution for the specified business date.", inputSchema: dateInput, annotations },
            input => this.read("execution-schedule", input));
        server.registerTool("compass_achievement", { description: "Evaluate an objective's actual results against its current or specified published version rules.", inputSchema: z.object({ objectiveId: id, date, versionId: id.optional() }), annotations },
            ({ objectiveId, date, versionId }) => this.read("objectives/" + objectiveId + "/achievement", { date, version_id: versionId }));
        server.registerTool("compass_daily_entry", { description: "Read the selected date's private journal, compass reflection and PDCA records. Requires journal scope.", inputSchema: dateInput, annotations },
            ({ date }) => this.read("daily-entries/" + date));
        server.registerTool("compass_daily_entry_dates", { description: "List dates with saved journal entries. End date is exclusive. Requires journal scope.", inputSchema: range.refine(value => value.from < value.to), annotations },
            input => this.read("daily-entries", { ...input, limit: 366 }));
        server.registerTool("compass_compasses", { description: "Read compass definitions and configurable cell labels. Requires journal scope.", inputSchema: empty, annotations },
            () => this.read("compasses"));
        server.registerTool("compass_compass_goals", { description: "Read goal references in the nine-grid for a date. Requires journal scope.", inputSchema: dateInput, annotations },
            input => this.read("compass-goals", input));
        server.registerTool("compass_review", { description: "Read a day, week, month, calendar quarter or year review using period 1, 2, 3, 4 or 5. Requires planning, execution and review scopes.", inputSchema: z.object({ date, period: z.enum(ReviewPeriod) }), annotations },
            input => this.read("period-reviews", input));
        server.registerTool("compass_custom_fields", { description: "Read space-level private custom field assignments and answers. Requires explicit custom fields and planning scopes.", inputSchema: empty, annotations },
            () => this.read("custom-fields"));

        return server;
    }
}
