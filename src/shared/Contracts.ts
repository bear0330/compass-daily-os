import { z } from "zod";

export const dateSchema = z.iso.date();
export const textSchema = z.string().max(20000);
export const titleSchema = z.string().trim().min(1).max(100);

export enum Phase {
    Plan = 1,
    Do = 2,
    Check = 3,
    Act = 4,
}

export const phaseLabels = {
    [Phase.Plan]: "P · 假設、行程",
    [Phase.Do]: "D · 事實、落差",
    [Phase.Check]: "C · 檢核、覺察",
    [Phase.Act]: "A · 改善、行動",
};

export const dailySchema = z.object({
    journal: textSchema,
    goal: textSchema,
    weather: z.string().max(100),
    mood: z.string().max(100),
    water: z.number().int().min(0).max(7),
    exercise: z.boolean(),
    success: textSchema,
    points: z.number().int().min(0).nullable(),
    reflections: z.array(z.object({
        itemId: z.number().int().positive(),
        content: textSchema,
    })).max(100),
    pdca: z.array(z.object({
        phase: z.enum(Phase),
        content: textSchema,
    })).length(4),
}).superRefine((value, context) => {
    if (new Set(value.reflections.map(item => item.itemId)).size !== value.reflections.length) {
        context.addIssue({ code: "custom", message: "Duplicate compass item" });
    }
    if (new Set(value.pdca.map(item => item.phase)).size !== 4) {
        context.addIssue({ code: "custom", message: "Each PDCA phase is required" });
    }
});

export type DailyInput = z.infer<typeof dailySchema>;
export type DailyEntry = DailyInput & { id: number | null; date: string };
export type CompassItem = { id: number; label: string; position: number };
export type Compass = { id: number; name: string; items: CompassItem[] };

export const compassSchema = z.object({
    name: titleSchema,
    items: z.array(z.object({
        id: z.number().int().positive(),
        label: titleSchema,
        position: z.number().int().min(1).max(9),
    })).length(9),
}).superRefine((value, context) => {
    if (new Set(value.items.map(item => item.id)).size !== 9 ||
        new Set(value.items.map(item => item.position)).size !== 9) {
        context.addIssue({ code: "custom", message: "Nine unique items and positions are required" });
    }
});

export type CompassInput = z.infer<typeof compassSchema>;
