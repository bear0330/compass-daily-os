import type { CSSProperties, DragEvent, MouseEvent } from "react";
import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type TimeBlock } from "../shared/TimeBlockContracts.ts";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";

export type TimeBlockDrag = { kind: "source"; key: string } | { kind: "block"; id: number; offset: number };
const dragType = "application/x-compass-time-block";

export function writeTimeBlockDrag(event: DragEvent, value: TimeBlockDrag) {
    event.dataTransfer.effectAllowed = value.kind === "source" ? "copy" : "move";
    event.dataTransfer.setData(dragType, JSON.stringify(value));
    event.dataTransfer.setData("text/plain", value.kind === "source" ? value.key : String(value.id));
}

export function TimeBlockTimeline({ blocks, editable = false, onSlot, onBlock, onDrop }: {
    blocks: TimeBlock[]; editable?: boolean; onSlot?: (minute: number) => void;
    onBlock?: (block: TimeBlock) => void; onDrop?: (value: TimeBlockDrag, minute: number) => void;
}) {
    const layout = TimeBlockLayout.placements(blocks);
    const hourHeight = TimeBlockLayout.hourHeight(blocks, editable);
    const span = DAY_PLAN_END - DAY_PLAN_START;
    const percent = (minutes: number) => minutes / span * 100 + "%";

    function minuteAt(event: MouseEvent<HTMLElement> | DragEvent<HTMLElement>) {
        const bounds = event.currentTarget.getBoundingClientRect();
        return DAY_PLAN_START + (event.clientY - bounds.top) / bounds.height * span;
    }

    function drop(event: DragEvent<HTMLDivElement>) {
        event.preventDefault();
        try {
            const value = JSON.parse(event.dataTransfer.getData(dragType)) as TimeBlockDrag;
            if (value.kind === "source" || value.kind === "block") {
                onDrop?.(value, minuteAt(event));
            }
        } catch {
            // A drop from another application is ignored.
        }
    }

    return <div className={"time-timeline" + (editable ? " time-timeline-editable" : "")} style={{ "--hour-height": hourHeight + "px" } as CSSProperties}>
        <div className="time-labels" aria-hidden="true">{TimeBlockLayout.hours.map(minute => <div key={minute}>{TimeBlockLayout.format(minute)}</div>)}<span className="time-end">24:00</span></div>
        <div className="time-track" onDragOver={editable ? event => event.preventDefault() : undefined} onDrop={editable ? drop : undefined}
            onClick={editable ? event => onSlot?.(TimeBlockLayout.snap(minuteAt(event), DAY_PLAN_STEP)) : undefined}>
            {TimeBlockLayout.hours.map(minute => <div className="time-hour" key={minute}/>)}
            {layout.blocks.map(({ block, lane }) => <button type="button" key={block.id} className="time-block" data-linked={block.objectiveId !== null || block.executionId !== null}
                aria-label={TimeBlockLayout.format(block.startMinute) + " 至 " + TimeBlockLayout.format(block.startMinute + block.durationMinutes) + " " + block.title}
                title={block.title + " · " + TimeBlockLayout.format(block.startMinute) + "–" + TimeBlockLayout.format(block.startMinute + block.durationMinutes)}
                draggable={editable} onDragStart={event => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const offset = Math.round((event.clientY - bounds.top) / bounds.height * block.durationMinutes / DAY_PLAN_STEP) * DAY_PLAN_STEP;
                    writeTimeBlockDrag(event, { kind: "block", id: block.id, offset });
                }}
                onClick={event => { event.stopPropagation(); onBlock?.(block); }}
                style={{ top: percent(block.startMinute - DAY_PLAN_START), height: percent(block.durationMinutes), left: lane / layout.lanes * 100 + "%", width: 100 / layout.lanes + "%" }}>
                <strong>{block.title}</strong>
                <small>{TimeBlockLayout.format(block.startMinute)}–{TimeBlockLayout.format(block.startMinute + block.durationMinutes)}</small>
            </button>)}
        </div>
    </div>;
}
