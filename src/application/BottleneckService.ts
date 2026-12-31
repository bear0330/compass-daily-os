import { BottleneckDraft } from "../domain/BottleneckDraft.ts";
import { BottleneckMissing } from "../domain/BottleneckMissing.ts";
import { BottleneckTimeline } from "../domain/BottleneckTimeline.ts";
import { BusinessDate } from "../domain/BusinessDate.ts";
import { EditConflict } from "../domain/EditConflict.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { bottleneckUpdateSchema, type Bottleneck, type BottleneckContent, type BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { draftSchema } from "../shared/PlanningContracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import type { PlanningService } from "./PlanningService.ts";

export interface BottleneckRepository {
    list(spaceId: number): Bottleneck[];
    save(spaceId: number, period: BottleneckPeriod, value: BottleneckContent): Bottleneck;
}

export class BottleneckService {
    constructor(private readonly repository: BottleneckRepository, private readonly planning: PlanningService) {}

    list(spaceId: number) {
        return this.repository.list(spaceId);
    }

    save(spaceId: number, input: unknown) {
        const { scale, period, expected, value } = bottleneckUpdateSchema.parse(input);
        PlanningCalendar.setKey({ scale, period });

        const current = new BottleneckTimeline(this.list(spaceId)).find({ scale, period });
        if (!StructuredValue.equals(current ? BottleneckDraft.of(current) : null, expected)) {
            throw new EditConflict("Bottleneck");
        }

        return this.repository.save(spaceId, { scale, period }, value);
    }

    /** Publishes the owner's plan once every due period with new goals names its bottleneck. */
    publishPlan(spaceId: number, input: unknown) {
        const { goals } = draftSchema.parse(input);
        const missing = new BottleneckTimeline(this.list(spaceId)).listMissing(this.planning.read(spaceId, false).goals, goals, BusinessDate.today());
        if (missing.length) {
            throw new BottleneckMissing(missing);
        }

        return this.planning.save(spaceId, input, true);
    }
}
