import { useEffect, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";
import { DAY_PLAN_START, DAY_PLAN_END, DAY_PLAN_STEP, type PersonalTimeBlock, type PersonalTimeBlockInput } from "../shared/TimeBlockContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import { Notice } from "./Fields.tsx";
import { TimeBlockEditor, type TimeBlockSource } from "./TimeBlockEditor.tsx";
import { TimeBlockTimeline, writeTimeBlockDrag, type TimeBlockDrag } from "./TimeBlockTimeline.tsx";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";

export function DailyTimePlan({ client, spaces, date, sources, notes, onNotes, onPlanChanged }: {
    client: HTTPClient; spaces: Space[]; date: string; sources: TimeBlockSource[];
    notes: string; onNotes: (value: string) => void; onPlanChanged: () => void;
}) {
    const [blocks, setBlocks] = useState<PersonalTimeBlock[]>([]);
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<string>();
    const [duration, setDuration] = useState(60);
    const [editor, setEditor] = useState<(PersonalTimeBlockInput & { id?: number })>();
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [reload, setReload] = useState(0);
    const [error, setError] = useState("");
    const [filterSpaceId, setFilterSpaceId] = useState<number>();

    const filteredSources = filterSpaceId === undefined ? sources : sources.filter(source => source.spaceId === filterSpaceId);
    const spaceNames = new Map(spaces.map(space => [space.id, space.name]));

    useEffect(() => {
        let active = true;
        setLoading(true);

        client.listPersonalTimeBlocks(date).then(value => {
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
    }, [client, date, reload]);

    async function save(value: PersonalTimeBlockInput, id?: number) {
        setBusy(true);
        setError("");

        try {
            const block = await client.savePersonalTimeBlock(date, value, id);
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
            await client.deletePersonalTimeBlock(date, id);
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

    function sourceBlock(key: string, minute: number): PersonalTimeBlockInput | undefined {
        const source = sources.find(item => item.key === key);
        const startMinute = TimeBlockLayout.snap(minute, DAY_PLAN_STEP);
        return source ? { spaceId: source.spaceId, title: source.title, startMinute, durationMinutes: Math.min(duration, DAY_PLAN_END - startMinute), objectiveId: source.objectiveId, executionId: source.executionId } : undefined;
    }

    function slot(minute: number) {
        if (busy || loading) {
            return;
        }

        const value = selected ? sourceBlock(selected, minute) : undefined;
        if (value) {
            void save(value);
        } else {
            setEditor({ spaceId: null, title: "", startMinute: minute, durationMinutes: Math.min(duration, DAY_PLAN_END - minute), objectiveId: null, executionId: null });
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
        <TimeBlockTimeline blocks={blocks} spaceNames={spaceNames} onBlock={block => { setEditor(block); setOpen(true); }}/>
        {notes && <details className="time-notes"><summary>假設與備註</summary><textarea aria-label="P 假設與備註" rows={3} value={notes} onChange={event => onNotes(event.target.value)}/></details>}
        {open && <Modal title={date + " · P 今日時間安排"} wide onClose={close}>
            <div className="time-plan-layout">
                <aside className="time-palette">
                    <h3>九宮格與今日目標</h3>
                    <p className="muted">拖到時間表，或點選項目後再點時間。</p>
                    <label className="field">預設安排時間<select value={duration} disabled={busy} onChange={event => setDuration(Number(event.target.value))}>{[15, 30, 60, 90, 120, 180, 240].map(minutes => <option key={minutes} value={minutes}>{minutes < 60 ? minutes + " 分鐘" : minutes / 60 + " 小時"}</option>)}</select></label>
                    <label className="field">來源空間<select value={filterSpaceId ?? ""} onChange={event => { setFilterSpaceId(event.target.value ? Number(event.target.value) : undefined); setSelected(undefined); }}><option value="">全部空間</option>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
                    <div className="time-source-list">{filteredSources.map(source => <button type="button" key={source.key} draggable={!busy} disabled={busy} aria-pressed={selected === source.key}
                        onDragStart={event => writeTimeBlockDrag(event, { kind: "source", key: source.key })}
                        onClick={() => { setSelected(previous => previous === source.key ? undefined : source.key); setEditor(undefined); }}>
                        <span>{source.title}</span><small>{source.caption}</small>
                    </button>)}</div>
                    {!filteredSources.length && <p className="muted">九宮格新增的行動會出現在這裡。</p>}
                    <button type="button" disabled={busy} onClick={() => { setSelected(undefined); setEditor({ spaceId: null, title: "", startMinute: DAY_PLAN_START, durationMinutes: duration, objectiveId: null, executionId: null }); }}>＋ 自由行程</button>
                    {editor && <TimeBlockEditor key={editor.id ?? editor.startMinute + "-" + editor.title} initial={editor} sources={sources} spaces={spaces} busy={busy} onSave={save} onRemove={remove} onCancel={() => setEditor(undefined)}/>}
                    {error && <Notice error>{error}</Notice>}
                    {busy && <p role="status" className="muted">儲存中…</p>}
                    <details className="time-notes"><summary>假設與備註</summary><textarea aria-label="P 假設與備註" rows={3} value={notes} onChange={event => onNotes(event.target.value)}/></details>
                </aside>
                <TimeBlockTimeline blocks={blocks} spaceNames={spaceNames} editable onSlot={slot} onBlock={block => { setSelected(undefined); setEditor(block); }} onDrop={drop}/>
            </div>
        </Modal>}
    </div>;
}
