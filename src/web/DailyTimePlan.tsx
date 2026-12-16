import { useEffect, useState } from "react";
import type { Compass } from "../shared/Contracts.ts";
import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type TimeBlock, type TimeBlockInput } from "../shared/TimeBlockContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import type { useDailyExecution } from "./CompassExecution.tsx";
import { Modal } from "./Modal.tsx";
import { Notice } from "./Fields.tsx";
import { TimeBlockEditor, type TimeBlockSource } from "./TimeBlockEditor.tsx";
import { TimeBlockTimeline, writeTimeBlockDrag, type TimeBlockDrag } from "./TimeBlockTimeline.tsx";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";

export function DailyTimePlan({ client, spaceId, date, data, compasses, notes, onNotes, onPlanChanged }: {
    client: HTTPClient; spaceId: number; date: string; data: ReturnType<typeof useDailyExecution>; compasses: Compass[];
    notes: string; onNotes: (value: string) => void; onPlanChanged: () => void;
}) {
    const [blocks, setBlocks] = useState<TimeBlock[]>([]);
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<string>();
    const [duration, setDuration] = useState(60);
    const [editor, setEditor] = useState<(TimeBlockInput & { id?: number })>();
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [reload, setReload] = useState(0);
    const [error, setError] = useState("");

    const labels = new Map(compasses.flatMap(compass => [...compass.items, ...compass.inactiveItems].map(item => [item.id, item.label] as const)));
    const sources: TimeBlockSource[] = [];
    for (const goal of data.goals.filter(goal => data.links.some(link => link.objectiveId === goal.id) || data.schedule.some(item => item.id === goal.id) || data.focus?.objectiveId === goal.id)) {
        sources.push({ key: "goal-" + goal.id, title: goal.title, caption: data.links.filter(link => link.objectiveId === goal.id).map(link => labels.get(link.itemId)).filter(Boolean).join(" · ") || "正式目標", objectiveId: goal.id, executionId: null });
    }
    for (const record of data.records.filter(record => record.checklist)) {
        sources.push({ key: "action-" + record.id, title: record.title || "今日行動", caption: record.compassItemIds.map(id => labels.get(id)).filter(Boolean).join(" · "), objectiveId: record.dailyObjectiveId ?? record.objectiveIds[0] ?? null, executionId: record.id });
    }

    useEffect(() => {
        let active = true;
        setLoading(true);
        client.listTimeBlocks(spaceId, date).then(value => {
            if (active) {
                setBlocks(value);
                setError("");
                if (reload > 0) {
                    onPlanChanged();
                }
            }
        }).catch(reason => {
            console.error("Time plan read failed", reason);
            if (active) {
                setError("無法讀取今日時間安排");
            }
        }).finally(() => { if (active) { setLoading(false); } });
        return () => { active = false; };
    }, [client, spaceId, date, reload]);

    async function save(value: TimeBlockInput, id?: number) {
        setBusy(true);
        setError("");
        try {
            const block = await client.saveTimeBlock(spaceId, date, value, id);
            setBlocks(previous => [...previous.filter(item => item.id !== block.id), block]);
            setEditor(undefined);
            setSelected(undefined);
            onPlanChanged();
        } catch (reason) {
            console.error("Time plan save failed", reason);
            setError("行程未儲存，請確認時間及關聯後重試。");
        } finally {
            setBusy(false);
        }
    }

    async function remove(id: number) {
        setBusy(true);
        setError("");
        try {
            await client.deleteTimeBlock(spaceId, date, id);
            setBlocks(previous => previous.filter(block => block.id !== id));
            setEditor(undefined);
            onPlanChanged();
        } catch (reason) {
            console.error("Time block removal failed", reason);
            setError("行程未能移除");
        } finally {
            setBusy(false);
        }
    }

    function sourceBlock(key: string, minute: number): TimeBlockInput | undefined {
        const source = sources.find(item => item.key === key);
        const startMinute = TimeBlockLayout.snap(minute, DAY_PLAN_STEP);
        return source ? { title: source.title, startMinute, durationMinutes: Math.min(duration, DAY_PLAN_END - startMinute), objectiveId: source.objectiveId, executionId: source.executionId } : undefined;
    }

    function slot(minute: number) {
        if (busy || loading) {
            return;
        }

        const value = selected ? sourceBlock(selected, minute) : undefined;
        if (value) {
            void save(value);
        } else {
            setEditor({ title: "", startMinute: minute, durationMinutes: Math.min(duration, DAY_PLAN_END - minute), objectiveId: null, executionId: null });
        }
    }

    function drop(value: TimeBlockDrag, minute: number) {
        if (busy || loading) {
            return;
        }

        if (value.kind === "source") {
            const input = sourceBlock(value.key, minute);
            if (input) {
                void save(input);
            }
        } else {
            const block = blocks.find(item => item.id === value.id);
            if (block && Number.isFinite(value.offset)) {
                void save({ ...block, startMinute: TimeBlockLayout.snap(minute - value.offset, block.durationMinutes) }, block.id);
            }
        }
    }

    function close() {
        if (!busy) {
            setOpen(false);
            setSelected(undefined);
            setEditor(undefined);
        }
    }

    return <div className="day-plan">
        <div className="section-heading"><h3><button type="button" className="plain time-plan-title" disabled={loading} onClick={() => setOpen(true)}>P · 今日時間安排</button></h3><div className="planning-actions"><button type="button" className="plain" disabled={loading || busy || open} onClick={() => setReload(value => value + 1)}>重新讀取時間表</button><button type="button" className="plain" disabled={loading} onClick={() => setOpen(true)}>編排時間 ↗</button></div></div>
        {error && !open && <><Notice error>{error}</Notice><button type="button" onClick={() => setReload(value => value + 1)}>重新讀取</button></>}
        <TimeBlockTimeline blocks={blocks} onBlock={block => { setEditor(block); setOpen(true); }}/>
        {notes && <details className="time-notes"><summary>假設與備註</summary><textarea aria-label="P 假設與備註" rows={3} value={notes} onChange={event => onNotes(event.target.value)}/></details>}
        {open && <Modal title={date + " · P 今日時間安排"} wide onClose={close}>
            <div className="time-plan-layout">
                <aside className="time-palette">
                    <h3>九宮格與今日目標</h3>
                    <p className="muted">拖到時間表，或點選項目後再點時間。</p>
                    <label className="field">預設安排時間<select value={duration} disabled={busy} onChange={event => setDuration(Number(event.target.value))}>{[15, 30, 60, 90, 120, 180, 240].map(minutes => <option key={minutes} value={minutes}>{minutes < 60 ? minutes + " 分鐘" : minutes / 60 + " 小時"}</option>)}</select></label>
                    <div className="time-source-list">{sources.map(source => <button type="button" key={source.key} draggable={!busy} disabled={busy} aria-pressed={selected === source.key}
                        onDragStart={event => writeTimeBlockDrag(event, { kind: "source", key: source.key })}
                        onClick={() => { setSelected(previous => previous === source.key ? undefined : source.key); setEditor(undefined); }}>
                        <span>{source.title}</span><small>{source.caption}</small>
                    </button>)}</div>
                    {!sources.length && <p className="muted">九宮格新增的行動會出現在這裡。</p>}
                    <button type="button" disabled={busy} onClick={() => { setSelected(undefined); setEditor({ title: "", startMinute: DAY_PLAN_START, durationMinutes: duration, objectiveId: null, executionId: null }); }}>＋ 自由行程</button>
                    {editor && <TimeBlockEditor key={editor.id ?? editor.startMinute + "-" + editor.title} initial={editor} sources={sources} busy={busy} onSave={save} onRemove={remove} onCancel={() => setEditor(undefined)}/>}
                    {error && <Notice error>{error}</Notice>}
                    {busy && <p role="status" className="muted">儲存中…</p>}
                    <details className="time-notes"><summary>假設與備註</summary><textarea aria-label="P 假設與備註" rows={3} value={notes} onChange={event => onNotes(event.target.value)}/></details>
                </aside>
                <TimeBlockTimeline blocks={blocks} editable onSlot={slot} onBlock={block => { setSelected(undefined); setEditor(block); }} onDrop={drop}/>
            </div>
        </Modal>}
    </div>;
}
