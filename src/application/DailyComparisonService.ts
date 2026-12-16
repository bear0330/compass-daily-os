import type { TimeBlock } from "../shared/TimeBlockContracts.ts";
import { dateSchema } from "../shared/Contracts.ts";
import { DailyComparisonEvaluator } from "../domain/DailyComparison.ts";
import { TimeBlockService } from "./TimeBlockService.ts";
import { ExecutionService } from "./ExecutionService.ts";
import { FocusService } from "./FocusService.ts";

export class DailyComparisonService {
    constructor(private readonly timeBlocks: TimeBlockService, private readonly execution: ExecutionService, private readonly focus: FocusService) {}

    readPersonal(date: string, spaceIds: number[]) {
        const day = dateSchema.parse(date);
        const blocks = this.timeBlocks.listPersonal(day);
        return this.compare(day, spaceIds, blocks);
    }

    read(spaceId: number, date: string) {
        const day = dateSchema.parse(date);
        const blocks = this.timeBlocks.list(spaceId, day);
        return this.compare(day, [spaceId], blocks);
    }

    private compare(day: string, spaceIds: number[], blocks: TimeBlock[]) {
        const records = spaceIds.flatMap(spaceId => this.execution.list(spaceId, day, day));
        const checkIns = spaceIds.flatMap(spaceId => this.focus.read(spaceId, day).checkIns);

        return DailyComparisonEvaluator.evaluate(day, blocks, records, checkIns, new Date());
    }
}
