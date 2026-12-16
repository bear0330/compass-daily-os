import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type TimeBlock } from "../shared/TimeBlockContracts.ts";

export class TimeBlockLayout {
    static readonly hours = Array.from({ length: (DAY_PLAN_END - DAY_PLAN_START) / 60 }, (_, index) => DAY_PLAN_START + index * 60);

    private static readonly minimumBlockHeight = 44;

    static hourHeight(blocks: TimeBlock[], editable: boolean) {
        const shortest = blocks.reduce((minutes, block) => Math.min(minutes, block.durationMinutes), Infinity);
        const defaultHeight = editable ? 54 : 34;

        return Math.max(defaultHeight, Math.ceil(this.minimumBlockHeight * 60 / shortest));
    }

    static format(minutes: number) {
        return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    }

    static snap(minutes: number, duration: number) {
        return Math.max(DAY_PLAN_START, Math.min(DAY_PLAN_END - duration, Math.round(minutes / DAY_PLAN_STEP) * DAY_PLAN_STEP));
    }

    static placements(blocks: TimeBlock[]) {
        const ends: number[] = [];
        const result = [...blocks].sort((a, b) => a.startMinute - b.startMinute || a.id - b.id).map(block => {
            let lane = ends.findIndex(end => end <= block.startMinute);
            if (lane < 0) {
                lane = ends.length;
            }

            ends[lane] = block.startMinute + block.durationMinutes;
            return { block, lane };
        });
        return { blocks: result, lanes: Math.max(1, ends.length) };
    }
}
