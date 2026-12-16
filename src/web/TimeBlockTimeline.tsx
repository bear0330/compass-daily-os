import type { DragEvent, MouseEvent } from "react";
import { DAY_PLAN_STEP, type PersonalTimeBlock } from "../shared/TimeBlockContracts.ts";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";

export type TimeBlockDrag = { kind: "source"; key: string } | { kind: "block"; id: number; offset: number };
const dragType = "application/x-compass-time-block";

export function writeTimeBlockDrag(event: DragEvent, value: TimeBlockDrag) {
    event.dataTransfer.effectAllowed = value.kind === "source" ? "copy" : "move";
    event.dataTransfer.setData(dragType, JSON.stringify(value));
    event.dataTransfer.setData("text/plain", value.kind === "source" ? value.key : String(value.id));
}

export function TimeBlockTimeline({ blocks, spaceNames, editable = false, onSlot, onBlock, onDrop }: {
    blocks: PersonalTimeBlock[]; spaceNames: Map<number, string>; editable?: boolean; onSlot?: (minute: number) => void;
    onBlock?: (block: PersonalTimeBlock) => void; onDrop?: (value: TimeBlockDrag, minute: number) => void;
}) {
    const layout = TimeBlockLayout.placements(blocks);
    const axis = new TimeBlockLayout(blocks, editable);
    const hours = TimeBlockLayout.hours.map(minute => ({ minute, height: axis.heightBetween(minute, minute + 60) }));

    function minuteAt(event: MouseEvent<HTMLElement> | DragEvent<HTMLElement>) {
        const bounds = event.currentTarget.getBoundingClientRect();
        return axis.minuteAt(event.clientY - bounds.top);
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

    return <div className={"time-timeline" + (editable ? " time-timeline-editable" : "")}>
        <div className="time-labels" aria-hidden="true">{hours.map(({ minute, height }) => <div key={minute} style={{ height }}>{TimeBlockLayout.format(minute)}</div>)}<span className="time-end">24:00</span></div>
        <div className="time-track" onDragOver={editable ? event => event.preventDefault() : undefined} onDrop={editable ? drop : undefined}
            onClick={editable ? event => onSlot?.(TimeBlockLayout.snap(minuteAt(event), DAY_PLAN_STEP)) : undefined}>
            {hours.map(({ minute, height }) => <div className="time-hour" key={minute} style={{ height }}/>)}
            {layout.blocks.map(({ block, lane }) => <button type="button" key={block.id} className="time-block" data-linked={block.objectiveId !== null || block.executionId !== null}
                aria-label={TimeBlockLayout.format(block.startMinute) + " 至 " + TimeBlockLayout.format(block.startMinute + block.durationMinutes) + " " + block.title}
                title={block.title + " · " + TimeBlockLayout.format(block.startMinute) + "–" + TimeBlockLayout.format(block.startMinute + block.durationMinutes)}
                draggable={editable} onDragStart={event => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const minute = axis.minuteAt(axis.position(block.startMinute) + event.clientY - bounds.top);
                    const offset = Math.round((minute - block.startMinute) / DAY_PLAN_STEP) * DAY_PLAN_STEP;
                    writeTimeBlockDrag(event, { kind: "block", id: block.id, offset });
                }}
                onClick={event => { event.stopPropagation(); onBlock?.(block); }}
                style={{ top: axis.position(block.startMinute), height: axis.heightBetween(block.startMinute, block.startMinute + block.durationMinutes), left: lane / layout.lanes * 100 + "%", width: 100 / layout.lanes + "%" }}>
                <strong>{block.title}</strong>
                <small>{TimeBlockLayout.format(block.startMinute)}–{TimeBlockLayout.format(block.startMinute + block.durationMinutes)} · {block.spaceId === null ? "共用" : spaceNames.get(block.spaceId)}</small>
            </button>)}
        </div>
    </div>;
}
