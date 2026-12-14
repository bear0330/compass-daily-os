import { z } from "zod";
import { StructuredValue } from "../shared/StructuredValue.ts";
import { FieldType, type FieldAssignment, type FieldSet, type CustomField, type FieldValue } from "../shared/CustomFieldContracts.ts";

export class CustomFieldValidation {
    static accepts(field: CustomField, value: FieldValue) {
        if (value === null) {
            return true;
        }
        switch (field.type) {
            case FieldType.Text:
            case FieldType.Multiline:
                return typeof value === "string";
            case FieldType.Number:
                return typeof value === "number" && Number.isFinite(value);
            case FieldType.Date:
                return z.iso.date().safeParse(value).success;
            case FieldType.Boolean:
                return typeof value === "boolean";
            case FieldType.Select:
                return typeof value === "string" && field.options.includes(value);
        }
    }

    static validate(assignments: FieldAssignment[], definitions: FieldSet[], previous: FieldAssignment[] = []) {
        const seen = new Set<number>();
        for (const assignment of assignments) {
            const definition = assignment.definition;
            const matches = [...definitions, ...previous.map(item => item.definition)].some(item =>
                item.id === definition.id && StructuredValue.equals(item, definition));
            if (seen.has(definition.id) || !matches) {
                throw new RangeError("Invalid custom field definition");
            }
            seen.add(definition.id);

            const fields = new Map(definition.fields.map(field => [field.id, field]));
            const values = new Set<number>();
            for (const answer of assignment.values) {
                const field = fields.get(answer.fieldId);
                if (!field || values.has(answer.fieldId) || !this.accepts(field, answer.value)) {
                    throw new RangeError("Invalid custom field value");
                }
                values.add(answer.fieldId);
            }
        }
    }
}
