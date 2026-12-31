import { executionInputSchema, executionUpdateSchema } from "../shared/ExecutionContracts.ts";
import { awarenessContentSchema, awarenessUpdateSchema } from "../shared/AwarenessContracts.ts";
import { personalPDCAUpdateSchema } from "../shared/PersonalDailyContracts.ts";
import { goalUpdateSchema, labelInputSchema } from "../shared/PlanningContracts.ts";
import { timePlanUpdateSchema, personalTimePlanUpdateSchema } from "../shared/TimeBlockContracts.ts";
import { bottleneckUpdateSchema } from "../shared/BottleneckContracts.ts";
import { checkpointScheduleSchema } from "../shared/FocusContracts.ts";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ReviewPeriod } from "../shared/ReviewContracts.ts";
import { CompassAPIClient, type Query } from "./CompassAPIClient.ts";

export class CompassTools {
    private static readonly date = z.iso.date();
    private static readonly id = z.number().int().positive();
    private static readonly dateInput = z.object({ date: this.date });
    private static readonly range = z.object({ from: this.date, to: this.date }).refine(value => value.from <= value.to && Date.parse(value.to) - Date.parse(value.from) <= 366 * 86400000, "Select an ordered date range of at most 367 days");
    private static readonly empty = z.object({});
    private static readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

    constructor(private readonly client: CompassAPIClient) {}

    createServer() {
        const server = new McpServer({ name: "compass-daily-os", version: "0.1.0" });
        const { date, id, dateInput, range, empty } = CompassTools;

        this.registerPersonalTools(server);
        this.register(server, "compass_objectives", "Read current published goals, labels, dates, parent links and version IDs.", empty, "objectives");
        this.registerGoalUpdater(server);
        this.registerLabelCreator(server);
        this.register(server, "compass_horizon", "Read a space's fixed seven-year end date and the owner's vision of a year and a week at that point; null when the owner has not set one. Goals at this horizon have scale 8 in compass_objectives.", empty, "horizon");
        this.register(server, "compass_bottlenecks", "Read a space's bottlenecks: the one thing limiting each month's or week's goals, its evidence and the owner's next step. The latest period that has begun is the one in force; daily work should serve it.", empty, "bottlenecks");
        this.registerBottleneckWriter(server);
        this.register(server, "compass_plan_version", "Read an immutable published planning collection version.", z.object({ versionId: id }), "plan-versions/:versionId");

        this.register(server, "compass_daily_focus", "Read a date's core goal, time budget, check-ins and next check time.", dateInput, "daily-focus/:date");
        this.register(server, "compass_focus_days", "Read each day's core goal in an inclusive date range, whether the owner marked it as working on the bottleneck (null when unmarked), and the obstacles reported. Use it with compass_bottlenecks to prepare a weekly review.", range, "focus-days", input => input);
        this.register(server, "compass_time_blocks", "Read a specific space's P time blocks in Taipei local minutes after midnight, not the unified daily plan.", dateInput, "time-blocks/:date");
        this.register(server, "compass_daily_comparison", "Read PDCA D: time allocation versus execution, check-ins and pending work.", dateInput, "daily-comparison/:date");
        this.register(server, "compass_checkpoints", "Read checkpoints in an inclusive business date range.", range, "checkpoints", input => input);
        this.registerCheckpointScheduler(server);
        this.registerTimePlanner(server);

        this.register(server, "compass_action_continuations", "Read unfinished actions available to continue from an earlier business date.", z.object({ date, sourceDate: date }), "action-continuations", input => ({ date: input.date, source_date: input.sourceDate }));
        this.register(server, "compass_work_states", "Read current goal work states or history for a specific goal.", z.object({ objectiveId: id.optional() }), "work-states", input => ({ objective_id: input.objectiveId }));
        this.register(server, "compass_resume_points", "Read recovery points and next actions.", empty, "resume-points");

        this.register(server, "compass_execution_records", "Read execution events in an inclusive date range, optionally filtered by goal.", range.safeExtend({ objectiveId: id.optional() }), "execution-records", ({ objectiveId, ...dates }) => ({ ...dates, objective_id: objectiveId }));
        this.registerExecutionWriter(server);
        this.register(server, "compass_metrics", "Read measurement definitions and units.", empty, "metrics");
        this.register(server, "compass_schedule", "Read planned execution for a business date.", dateInput, "execution-schedule", input => input);
        this.register(server, "compass_achievement", "Evaluate a goal against current or specified published rules.", z.object({ objectiveId: id, date, versionId: id.optional() }), "objectives/:objectiveId/achievement", input => ({ date: input.date, version_id: input.versionId }));

        this.register(server, "compass_daily_entry", "Read space notes and compass reflections, plus historical pre-migration daily fields. For current shared daily fields use compass_personal_daily_summary with the corresponding grant.", dateInput, "daily-entries/:date");
        this.register(server, "compass_daily_entry_dates", "List dates with saved journal entries; end date is exclusive.", range.refine(value => value.from < value.to), "daily-entries", input => ({ ...input, limit: 366 }));
        this.register(server, "compass_compasses", "Read compass definitions and cell labels.", empty, "compasses");
        this.register(server, "compass_compass_goals", "Read goal references in the nine-grid for a date.", dateInput, "compass-goals", input => input);

        this.register(server, "compass_review", "Read day, week, month, quarter or year review using period 1, 2, 3, 4 or 5.", z.object({ date, period: z.enum(ReviewPeriod) }), "period-reviews", input => input);
        this.register(server, "compass_custom_fields", "Read explicitly authorized private space custom field assignments.", empty, "custom-fields");

        return server;
    }

    private register<S extends z.ZodObject>(server: McpServer, name: string, description: string, schema: S, path: string, query?: (input: z.infer<S>) => Query) {
        const example = path.replace(/:(\w+)/g, (_, key) => key === "date" ? "2027-01-01" : "1");
        if (!this.client.canAccess(example)) {
            return;
        }

        server.registerTool(name, { description: description + " Specify spaceId when multiple spaces are granted.", inputSchema: schema.safeExtend({ spaceId: CompassTools.id.optional() }), annotations: CompassTools.annotations }, async input => {
            const { spaceId, ...parameters } = input as z.infer<S> & { spaceId?: number };
            const value = parameters as z.infer<S>;
            const resource = path.replace(/:(\w+)/g, (_, key) => encodeURIComponent(String(value[key])));
            return this.invoke(() => this.client.read(resource, query?.(value), spaceId));
        });
    }

    private registerExecutionWriter(server: McpServer) {
        const spaceId = CompassTools.id.optional();

        if (this.client.canAccess("execution-records", "POST")) {
            server.registerTool("compass_create_execution_record", {
                description: "Record an actual execution event or explicitly requested checklist action in an authorized space. Use Taipei business date, title, content, completion (1 not done, 2 done, null unknown), objectiveIds, measurements, compassItemIds, optional labelIds (space label IDs from compass_objectives), optional checklist and actual human effortMinutes. Use empty arrays when not linked. Do not invent completion or effort; check existing records before creating to avoid duplicates. Specify spaceId when multiple spaces are granted.",
                inputSchema: executionInputSchema.safeExtend({ spaceId }),
                annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
            }, ({ spaceId, ...input }) => this.invoke(() => this.client.createExecution(input, spaceId)));
        }

        if (this.client.canAccess("objectives/1/daily-action/2027-01-01", "PUT")) {
            server.registerTool("compass_ensure_daily_goal_action", {
                description: "Ensure the one direct pending action for a published goal and Taipei business date. Reuses existing direct action and preserves all recorded facts; links existing nine-grid references. Call only when the user intends to work on the goal or needs to record its actual execution. Does not complete the action or fill effort. Specify spaceId when multiple spaces are granted.",
                inputSchema: z.object({ objectiveId: CompassTools.id, date: CompassTools.date, spaceId }),
                annotations: { ...CompassTools.annotations, readOnlyHint: false },
            }, ({ objectiveId, date, spaceId }) => this.invoke(() => this.client.ensureDirectAction(objectiveId, date, spaceId)));
        }

        if (this.client.canAccess("execution-records/1/changes", "PUT")) {
            server.registerTool("compass_update_execution_record", {
                description: "Update an existing editable execution record. First read compass_execution_records, pass the returned record as expected and specify only changed fields in changes (title, content, completion, effortMinutes, objectiveIds, labelIds, measurements, compassItemIds). Omitted fields stay unchanged. Date and checklist type stay unchanged; check-in records are not editable here. HTTP 409 means the record changed; reread and reconsider. No deletion. Specify spaceId when multiple spaces are granted.",
                inputSchema: executionUpdateSchema.extend({ executionId: CompassTools.id, spaceId }),
                annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
            }, ({ executionId, spaceId, ...input }) => this.invoke(() => this.client.updateExecution(executionId, input, spaceId)));
        }
    }

    private registerGoalUpdater(server: McpServer) {
        if (!this.client.canAccess("objectives/1", "PUT")) {
            return;
        }

        server.registerTool("compass_update_objective", {
            description: "Update explicitly supplied fields of one existing published goal. Read compass_objectives first, use its revision as expectedRevision and the stable objective ID. Omitted fields and other goals remain unchanged. To append a link to description, include the existing description followed by the link. Updates publish a new version; previous versions remain immutable. An active owner draft or stale revision returns HTTP 409; do not overwrite or publish that draft. Custom field changes require the additional CustomFields permission. This tool does not create or delete goals.",
            inputSchema: goalUpdateSchema.extend({ objectiveId: CompassTools.id, spaceId: CompassTools.id.optional() }),
            annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
        }, ({ objectiveId, spaceId, ...input }) => this.invoke(() => this.client.updateGoal(objectiveId, input, spaceId)));
    }

    private registerBottleneckWriter(server: McpServer) {
        if (!this.client.canAccess("bottlenecks", "PUT")) {
            return;
        }

        server.registerTool("compass_save_bottleneck", {
            description: "Save the one bottleneck of a month (scale 4, period is its first day) or week (scale 5, period is its Monday), only after the owner has decided it. You may suggest candidates from the plan and records, but the owner chooses. Read compass_bottlenecks first; pass the period's saved content, evidence, nextAction and change as expected, or null when it has none. When the previous bottleneck continues, repeat its content and evidence with change 1. On HTTP 409 reread and reconsider. Specify spaceId when multiple spaces are granted.",
            inputSchema: bottleneckUpdateSchema.extend({ spaceId: CompassTools.id.optional() }),
            annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
        }, ({ spaceId, ...input }) => this.invoke(() => this.client.saveBottleneck(input, spaceId)));
    }

    private registerLabelCreator(server: McpServer) {
        if (!this.client.canAccess("labels", "POST")) {
            return;
        }

        server.registerTool("compass_create_label", {
            description: "Create a label for goals and actions in an authorized space. Read compass_objectives first and reuse an existing label that already has the same meaning; an archived label is not reusable. Supply a name and a #RRGGBB color; omit position to place the label last. Returns the new label ID, which compass_update_objective and the execution record tools accept in labelIds. Does not attach the label to any goal or action and cannot rename or archive labels. Specify spaceId when multiple spaces are granted.",
            inputSchema: labelInputSchema.extend({ spaceId: CompassTools.id.optional() }),
            annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
        }, ({ spaceId, ...input }) => this.invoke(() => this.client.createLabel(input, spaceId)));
    }

    private registerCheckpointScheduler(server: McpServer) {
        if (!this.client.canAccess("daily-focus/2027-01-01/checkpoint", "PUT")) {
            return;
        }

        server.registerTool("compass_schedule_checkpoint", {
            description: "Set or replace the next checkpoint for an existing active focus, without changing its commitment or recording progress. Read compass_daily_focus first; pass the pending checkpoint ID (status 1) for that focus, or null if none. Use a future timestamp with UTC offset and a meaningful reason. On HTTP 409, read the latest focus and reconsider. This saves a checkpoint, not an assistant wake-up schedule.",
            inputSchema: checkpointScheduleSchema.extend({ date: CompassTools.date, spaceId: CompassTools.id.optional() }),
            annotations: { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false },
        }, ({ date, spaceId, ...input }) => this.invoke(() => this.client.scheduleCheckpoint(date, input, spaceId)));
    }

    private registerTimePlanner(server: McpServer) {
        if (!this.client.canAccess("time-blocks/2027-01-01", "PUT")) {
            return;
        }

        server.registerTool("compass_update_time_plan", {
            description: "Arrange daily PDCA P time blocks around known meetings and existing commitments. First read compass_time_blocks for the date and pass its full unchanged array as expectedBlocks; read compass_daily_focus, compass_execution_records, compass_compass_goals and compass_schedule where authorized. Upserts without id create a block; with id update that block. Only explicit removeIds delete blocks; omitted blocks are preserved. Minutes are Taipei local minutes since midnight, 420–1440, in 15-minute increments. Link actual goal/action IDs or use null for free blocks. Keep existing appointments, avoid unintended overlap, and leave breaks and buffers; intentional parallel work is allowed. Never mark actions done or modify calendar events. On HTTP 409 read the latest P and reconsider. Returns the saved timeline.",
            inputSchema: timePlanUpdateSchema.safeExtend({ date: CompassTools.date, spaceId: CompassTools.id.optional() }),
            annotations: { ...CompassTools.annotations, readOnlyHint: false, destructiveHint: true, idempotentHint: false },
        }, ({ date, spaceId, ...input }) => this.invoke(() => this.client.updateTimePlan(date, input, spaceId)));
    }

    private registerPersonalTools(server: McpServer) {
        server.registerTool("compass_spaces", { description: "List the currently authorized spaces and their IDs.", inputSchema: CompassTools.empty, annotations: CompassTools.annotations }, () => this.invoke(() => this.client.readPersonal("authorized-spaces")));

        const resources = [
            { name: "compass_personal_time_plan", path: "time-plan", description: "Read the unified time plan. Unauthorized blocks appear only as busy intervals; do not change them." },
            { name: "compass_personal_daily_summary", path: "daily-summary", description: "Read authorized personal shared daily fields, including revision when PDCA is readable." },
            { name: "compass_personal_daily_focus", path: "daily-focus", description: "Read active focus across authorized spaces. A private focus is indicated without exposing its content." },
            { name: "compass_awareness_day", path: "awareness-days", description: "Read one day of the owner's six-times awareness book (六時書): moments noticed as wholesome (positive) or unwholesome (negative), their follow-ups and what the owner picked at the end of the day. Private inner reflections: use them only to support the owner, never repeat them to others, and never count or score them." },
        ];
        for (const resource of resources) {
            if (this.client.canAccessPersonal(resource.path + "/2027-01-01")) {
                server.registerTool(resource.name, { description: resource.description, inputSchema: CompassTools.dateInput, annotations: CompassTools.annotations }, ({ date }) => this.invoke(() => this.client.readPersonal(resource.path + "/" + date)));
            }
        }

        if (this.client.canAccessPersonal("daily-pdca/2027-01-01", "PUT")) {
            server.registerTool("compass_update_personal_pdca", {
                description: "Update selected phases of the shared daily PDCA (1 Plan, 2 Do, 3 Check, 4 Act). Read compass_personal_daily_summary first and use its revision as expectedRevision. Only specified phases are replaced; preserve existing text when appending. Other fields are unchanged. On HTTP 409 reread and reconsider; unresolved migrated data requires owner review.",
                inputSchema: personalPDCAUpdateSchema.safeExtend({ date: CompassTools.date }),
                annotations: { ...CompassTools.annotations, readOnlyHint: false, destructiveHint: true, idempotentHint: false },
            }, ({ date, ...input }) => this.invoke(() => this.client.updatePersonalPDCA(date, input)));
        }

        this.registerAwarenessWriter(server);

        if (this.client.canAccessPersonal("time-plan/2027-01-01", "PUT")) {
            server.registerTool("compass_update_personal_time_plan", {
                description: "Update only explicitly writable space blocks or shared unlinked appointments. Read compass_personal_time_plan first and provide its unchanged result as expected. Omitted blocks remain unchanged. Use spaceId null only for a shared appointment without a goal or action link.",
                inputSchema: personalTimePlanUpdateSchema.safeExtend({ date: CompassTools.date }),
                annotations: { ...CompassTools.annotations, readOnlyHint: false, destructiveHint: true, idempotentHint: false },
            }, ({ date, ...input }) => this.invoke(() => this.client.updatePersonalPlan(date, input)));
        }
    }

    private registerAwarenessWriter(server: McpServer) {
        const { date, id } = CompassTools;
        const annotations = { ...CompassTools.annotations, readOnlyHint: false, idempotentHint: false };

        if (this.client.canAccessPersonal("awareness-days/2027-01-01/notes", "POST")) {
            server.registerTool("compass_create_awareness_note", {
                description: "Record a moment in the owner's six-times awareness book, only with what the owner told you, in the owner's words. Fill positive, negative or both; leave everything the owner did not mention empty, null or false. At most three notes per day can have isBest and three isImprovement, and only the owner picks them. Read compass_awareness_day first for theme IDs and to avoid duplicates.",
                inputSchema: awarenessContentSchema.extend({ date }),
                annotations,
            }, ({ date, ...input }) => this.invoke(() => this.client.createAwarenessNote(date, input)));
        }

        if (this.client.canAccessPersonal("awareness-days/2027-01-01/notes/1", "PUT")) {
            server.registerTool("compass_update_awareness_note", {
                description: "Edit one awareness note at the owner's request. Read compass_awareness_day first, pass the note without its id and action as expected and the complete new content as value, keeping text the owner did not ask to change. Do not judge or rewrite the owner's feelings. On HTTP 409 reread and reconsider. No deletion.",
                inputSchema: awarenessUpdateSchema.extend({ date, noteId: id }),
                annotations,
            }, ({ date, noteId, ...input }) => this.invoke(() => this.client.updateAwarenessNote(date, noteId, input)));
        }
    }

    private async invoke(operation: () => Promise<unknown>) {
        try {
            const data = await operation();
            return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
        } catch (error) {
            console.error("Compass MCP operation failed", error instanceof Error ? error.name : "Unknown error");
            const message = error instanceof Error && /^Compass API returned HTTP \d{3}$/.test(error.message)
                ? error.message : "Compass API request failed";
            return { isError: true, content: [{ type: "text" as const, text: message }] };
        }
    }
}
