import { TEXT_LIMIT } from "./TextLimits.ts";
import { z } from "zod";

export enum FieldType {
    Text = 1,
    Multiline = 2,
    Number = 3,
    Date = 4,
    Boolean = 5,
    Select = 6,
}

export const fieldTypeLabels = {
    [FieldType.Text]: "單行文字",
    [FieldType.Multiline]: "多行文字",
    [FieldType.Number]: "數字",
    [FieldType.Date]: "日期",
    [FieldType.Boolean]: "核取方塊",
    [FieldType.Select]: "單選",
};

const id = z.number().int().positive();
const title = z.string().trim().min(1).max(120);
export const fieldInputSchema = z.object({
    title,
    description: z.string().max(2000),
    type: z.enum(FieldType),
    options: z.array(title).max(100),
    position: z.number().int().nonnegative(),
}).superRefine((value, context) => {
    if (value.type === FieldType.Select && (!value.options.length || new Set(value.options).size !== value.options.length)) {
        context.addIssue({ code: "custom", message: "Select fields require unique options" });
    }
});
export const fieldSchema = z.object({
    ...fieldInputSchema.shape,
    id,
});
export const fieldSetInputSchema = z.object({ name: title, description: z.string().max(2000) });
export const fieldSetSchema = z.object({ ...fieldSetInputSchema.shape, id, fields: z.array(fieldSchema).max(100) });
export const fieldValueSchema = z.union([z.string().max(TEXT_LIMIT), z.number(), z.boolean(), z.null()]);
export const assignmentSchema = z.object({
    definition: fieldSetSchema,
    values: z.array(z.object({ fieldId: id, value: fieldValueSchema })).max(100),
});
export const assignmentsSchema = z.array(assignmentSchema).max(30);
export type FieldInput = z.infer<typeof fieldInputSchema>;
export type FieldSetInput = z.infer<typeof fieldSetInputSchema>;
export type CustomField = z.infer<typeof fieldSchema>;
export type FieldSet = z.infer<typeof fieldSetSchema>;
export type FieldValue = z.infer<typeof fieldValueSchema>;
export type FieldAssignment = z.infer<typeof assignmentSchema>;
