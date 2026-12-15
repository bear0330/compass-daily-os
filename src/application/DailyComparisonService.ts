import { dateSchema } from "../shared/Contracts.ts";
import { DailyComparisonEvaluator } from "../domain/DailyComparison.ts";
import { TimeBlockService } from "./TimeBlockService.ts";
import { ExecutionService } from "./ExecutionService.ts";
import { FocusService } from "./FocusService.ts";

export class DailyComparisonService {
    constructor(private readonly timeBlocks: TimeBlockService, private readonly execution: ExecutionService, private readonly focus: FocusService) {}

    read(spaceId: number, date: string) {
        const day = dateSchema.parse(date);
        const blocks = this.timeBlocks.list(spaceId, day);
        const records = this.execution.list(spaceId, day, day);
        const checkIns = this.focus.read(spaceId, day).checkIns;
        return DailyComparisonEvaluator.evaluate(day, blocks, records, checkIns, new Date());
    }
}
