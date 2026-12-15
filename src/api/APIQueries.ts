import { z } from "zod";
import { ReviewPeriod } from "../shared/ReviewContracts.ts";

export class APIQueries {
    static readonly id = z.coerce.number().int().positive();
    static readonly date = z.iso.date();
    static readonly dateInput = z.object({ date: this.date });
    static readonly range = z.object({ from: this.date, to: this.date }).refine(value => value.from <= value.to);
    static readonly executions = this.range.safeExtend({ objective_id: this.id.optional() });
    static readonly achievement = this.dateInput.extend({ version_id: this.id.optional() });
    static readonly daily = z.object({ from: this.date, to: this.date, limit: z.coerce.number().int().min(1).max(366).default(100) }).refine(value => value.from < value.to, { message: "Invalid date range" });
    static readonly review = z.object({ period: z.coerce.number().pipe(z.enum(ReviewPeriod)), date: this.date });
}
