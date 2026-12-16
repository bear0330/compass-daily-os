import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type TimeBlock } from "../shared/TimeBlockContracts.ts";

export class TimeBlockLayout {
    static readonly hours = Array.from({ length: (DAY_PLAN_END - DAY_PLAN_START) / 60 }, (_, index) => DAY_PLAN_START + index * 60);

    private static readonly minimumBlockHeight = 44;
    private static readonly slotCount = (DAY_PLAN_END - DAY_PLAN_START) / DAY_PLAN_STEP;
    private readonly offsets: number[];

    private static slotIndex(minute: number) {
        return (minute - DAY_PLAN_START) / DAY_PLAN_STEP;
    }

    constructor(blocks: TimeBlock[], editable: boolean) {
        const compactHourHeight = editable ? 54 : 34;
        const heights = Array<number>(TimeBlockLayout.slotCount).fill(compactHourHeight * DAY_PLAN_STEP / 60);
        const ordered = [...blocks].sort((a, b) => a.durationMinutes - b.durationMinutes || a.startMinute - b.startMinute || a.id - b.id);

        // Expand only occupied slots, satisfying shorter blocks before longer ones.
        for (const block of ordered) {
            const start = TimeBlockLayout.slotIndex(block.startMinute);
            const count = block.durationMinutes / DAY_PLAN_STEP;
            const end = start + count;
            const height = heights.slice(start, end).reduce((sum, value) => sum + value, 0);
            const extra = Math.max(0, TimeBlockLayout.minimumBlockHeight - height) / count;

            for (let index = start; index < end; index++) {
                heights[index] += extra;
            }
        }

        this.offsets = [0];
        let offset = 0;
        for (const height of heights) {
            offset += height;
            this.offsets.push(offset);
        }
    }

    position(minute: number) {
        const slot = Math.max(0, Math.min(TimeBlockLayout.slotCount, TimeBlockLayout.slotIndex(minute)));
        const index = Math.floor(slot);
        if (index === TimeBlockLayout.slotCount) {
            return this.offsets[index];
        }

        return this.offsets[index] + (slot - index) * (this.offsets[index + 1] - this.offsets[index]);
    }

    minuteAt(offset: number) {
        const position = Math.max(0, offset);
        const next = this.offsets.findIndex(value => value > position);
        if (next === -1) {
            return DAY_PLAN_END;
        }

        const index = next - 1;
        const fraction = (position - this.offsets[index]) / (this.offsets[next] - this.offsets[index]);
        return DAY_PLAN_START + (index + fraction) * DAY_PLAN_STEP;
    }

    heightBetween(start: number, end: number) {
        return this.position(end) - this.position(start);
    }

    static format(minutes: number) {
        return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    }

    static snap(minutes: number, duration: number) {
        return Math.max(DAY_PLAN_START, Math.min(DAY_PLAN_END - duration, Math.round(minutes / DAY_PLAN_STEP) * DAY_PLAN_STEP));
    }

    static placements<T extends TimeBlock>(blocks: T[]) {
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
