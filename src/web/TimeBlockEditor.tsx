import type { Space } from "../shared/PlanningContracts.ts";
import { useState } from "react";
import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type PersonalTimeBlockInput } from "../shared/TimeBlockContracts.ts";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";

export type TimeBlockSource = { key: string; title: string; caption: string; spaceId: number; objectiveId: number | null; executionId: number | null };

export function TimeBlockEditor({ initial, sources, spaces, busy, onSave, onRemove, onCancel }: {
    initial: PersonalTimeBlockInput & { id?: number }; sources: TimeBlockSource[]; spaces: Space[]; busy: boolean;
    onSave: (value: PersonalTimeBlockInput, id?: number) => void; onRemove: (id: number) => void; onCancel: () => void;
}) {
    const [value, setValue] = useState(initial);
    const selected = sources.find(source => source.objectiveId === value.objectiveId && source.executionId === value.executionId);
    const starts = Array.from({ length: (DAY_PLAN_END - DAY_PLAN_START) / DAY_PLAN_STEP }, (_, index) => DAY_PLAN_START + index * DAY_PLAN_STEP);
    const durations = Array.from({ length: (DAY_PLAN_END - value.startMinute) / DAY_PLAN_STEP }, (_, index) => (index + 1) * DAY_PLAN_STEP);

    function selectSource(key: string) {
        if (key === "current") {
            return;
        }
        const source = sources.find(item => item.key === key);
        setValue(previous => ({ ...previous, spaceId: source?.spaceId ?? null, objectiveId: source?.objectiveId ?? null, executionId: source?.executionId ?? null, title: source?.title ?? previous.title }));
    }

    return <fieldset disabled={busy} className="time-editor">
        <label className="field">行程名稱<input autoFocus value={value.title} maxLength={120} placeholder="例如：開會、撰寫文章" onChange={event => setValue(previous => ({ ...previous, title: event.target.value }))}/></label>
        <label className="field">關聯目標／行動（選填）<select value={selected?.key ?? (value.executionId !== null || value.objectiveId !== null ? "current" : "")} onChange={event => selectSource(event.target.value)}>
            <option value="">自由行程</option>
            {!selected && (value.executionId !== null || value.objectiveId !== null) && <option value="current">保留原有關聯</option>}
            {sources.map(source => <option key={source.key} value={source.key}>{source.caption} · {source.title}</option>)}
        </select></label>
        {value.objectiveId === null && value.executionId === null && <label className="field">行程歸屬<select value={value.spaceId ?? ""} onChange={event => setValue(previous => ({ ...previous, spaceId: event.target.value ? Number(event.target.value) : null }))}><option value="">個人共用</option>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>}
        <div className="planning-form-grid">
            <label className="field" htmlFor="time-block-start">開始時間<select id="time-block-start" value={value.startMinute} onChange={event => {
                const startMinute = Number(event.target.value);
                setValue(previous => ({ ...previous, startMinute, durationMinutes: Math.min(previous.durationMinutes, DAY_PLAN_END - startMinute) }));
            }}>{starts.map(minute => <option key={minute} value={minute}>{TimeBlockLayout.format(minute)}</option>)}</select></label>
            <label className="field">安排時間<select value={value.durationMinutes} onChange={event => setValue(previous => ({ ...previous, durationMinutes: Number(event.target.value) }))}>{durations.map(minutes => <option key={minutes} value={minutes}>{minutes < 60 ? minutes + " 分鐘" : Math.floor(minutes / 60) + " 小時" + (minutes % 60 ? " " + minutes % 60 + " 分鐘" : "")}</option>)}</select></label>
        </div>
        <p className="muted">結束：{TimeBlockLayout.format(value.startMinute + value.durationMinutes)}</p>
        <div className="planning-actions">{value.id !== undefined && <button type="button" onClick={() => onRemove(value.id!)}>移除行程</button>}<button type="button" onClick={onCancel}>取消</button><button type="button" className="primary" disabled={!value.title.trim()} onClick={() => onSave(value, value.id)}>儲存行程</button></div>
    </fieldset>;
}
