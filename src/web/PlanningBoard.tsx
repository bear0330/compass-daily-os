import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { useEffect, useState } from "react";
import { PlanningMerge, type PlanningOverlap } from "../domain/PlanningMerge.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { Scale, scaleLabels, type Goal, type GoalSnapshot, type VersionSnapshot, type PlanContent, type PlanningState, type Space } from "../shared/PlanningContracts.ts";
import { BottleneckTimeline } from "../domain/BottleneckTimeline.ts";
import type { BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { BottleneckDialog } from "./BottleneckDialog.tsx";
import { DraftSaver } from "./DraftSaver.ts";
import { HTTPClient, HTTPError } from "./HTTPClient.ts";
import { LocalClock } from "./LocalClock.ts";
import { CombinedTextNotice, Notice } from "./Fields.tsx";
import { HorizonPanel } from "./HorizonPanel.tsx";
import { LabelBadges } from "./LabelBadges.tsx";
import { GoalEditor } from "./GoalEditor.tsx";
import { AssignmentEditor } from "./CustomFieldEditor.tsx";
import type { FieldSet, FieldAssignment } from "../shared/CustomFieldContracts.ts";

export function PlanningBoard({ client, space, date, onDirtyChange }: { client: HTTPClient; space: Space; date: string; onDirtyChange: (value: boolean) => void }) {
    const [state, setState] = useState<PlanningState>();
    const [definitions, setDefinitions] = useState<FieldSet[]>([]);
    const [collectionFields, setCollectionFields] = useState<Record<string, FieldAssignment[]>>({});
    const [goals, setGoals] = useState<Goal[]>([]);
    const [attempted, setAttempted] = useState<PlanContent>();
    const [overlaps, setOverlaps] = useState<PlanningOverlap[]>([]);
    const [scale, setScale] = useState(Scale.Year);
    const [year, setYear] = useState(Number(date.slice(0, 4)));
    const [month, setMonth] = useState(Number(date.slice(5, 7)));
    const [editor, setEditor] = useState<Goal>();
    const [horizonEditing, setHorizonEditing] = useState(false);
    const [bottlenecks, setBottlenecks] = useState(() => new BottleneckTimeline([]));
    const [bottleneckEditor, setBottleneckEditor] = useState<BottleneckPeriod>();
    /** Periods that hold back the publication until their bottleneck is written. */
    const [awaited, setAwaited] = useState<BottleneckPeriod[]>([]);
    const [history, setHistory] = useState<VersionSnapshot>();
    const [historyId, setHistoryId] = useState<number>();
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState(false);
    const unsaved = dirty || Boolean(editor) || horizonEditing;

    useEffect(() => {
        let active = true;
        Promise.all([client.readPlanning(space.id), client.listFieldSets(), client.listBottlenecks(space.id)]).then(([value, sets, saved]) => {
            if (active) {
                show(value);
                setDefinitions(sets);
                setBottlenecks(new BottleneckTimeline(saved));
            }
        }).catch(reason => {
            console.error("Planning load failed", reason);
            if (active) {
                setError(true);
                setMessage("規劃讀取失敗");
            }
        });
        return () => { active = false; };
    }, [client, space.id]);

    useEffect(() => {
        onDirtyChange(unsaved);
        return () => { onDirtyChange(false); };
    }, [unsaved, onDirtyChange]);

    useEffect(() => {
        const guard = (event: BeforeUnloadEvent) => {
            if (unsaved) {
                event.preventDefault();
                event.returnValue = "";
            }
        };
        window.addEventListener("beforeunload", guard);
        return () => window.removeEventListener("beforeunload", guard);
    }, [unsaved]);

    useEffect(() => {
        if (!state || !dirty || busy || editor || history || error) {
            return;
        }

        const timer = window.setTimeout(() => void saveDraft(), 350);
        return () => window.clearTimeout(timer);
    }, [state, dirty, busy, editor, history, error, goals, collectionFields]);

    /** Replaces the page's content with a saved plan, or with edits that still have to be saved on top of it. */
    function show(value: PlanningState, content: PlanContent = value) {
        setState(value);
        setGoals(content.goals);
        setCollectionFields(content.collectionFields);
        setDirty(content !== value);
        setAttempted(undefined);
    }

    async function run(operation: () => Promise<void>) {
        setBusy(true);
        setMessage("");

        try {
            await operation();
            setError(false);
        } catch (reason) {
            console.error("Planning operation failed", reason);
            setError(true);
            setMessage("操作未完成：" + (reason instanceof Error ? reason.message : "請重新嘗試"));
        } finally {
            setBusy(false);
        }
    }

    function updateGoals(next: Goal[]) {
        setGoals(next);
        setError(false);
        setDirty(true);
    }

    async function create(period: string | null, parentId: number | null = null) {
        await run(async () => {
            const { id } = await client.allocateGoal(space.id);
            setEditor({
                id, title: "", description: "", dimensionId: null, parentId,
                scale: parentId === null ? scale : Scale.Unscheduled,
                period: parentId === null ? period : null,
                deadline: null, labelIds: [], position: goals.length,
            });
        });
    }

    function saveEditor(goal: Goal) {
        updateGoals([...goals.filter(item => item.id !== goal.id), goal]);
        setEditor(undefined);
    }

    function move(id: number, period: string | null) {
        if (busy || !goals.some(goal => goal.id === id)) {
            return;
        }

        updateGoals(goals.map(goal => goal.id === id ? { ...goal, scale, period, position: goals.length } : goal));
    }

    async function saveDraft() {
        if (!state || editor) {
            return;
        }

        await run(async () => {
            let latest = state;
            const value = { goals, collectionFields };
            setAttempted(value);

            const result = await DraftSaver.save<PlanningState, PlanContent, PlanningOverlap>({ base: state, attempted, value }, {
                send: draft => client.savePlanning(space.id, { ...draft.value, revision: latest.revision }, false),
                readLatest: async () => latest = await client.readPlanning(space.id),
                merge: (known, local, saved) => {
                    const merge = new PlanningMerge();
                    return { value: merge.apply(known, local, saved), combined: merge.overlaps };
                },
            });

            if ("draft" in result) {
                show(latest, result.draft.value);
                setOverlaps(previous => [...previous, ...result.combined]);
                return;
            }

            show(result.saved);
        });
    }

    /** Runs a decision the owner made on the displayed plan; when that plan is outdated, the owner decides again on the latest one. */
    async function decide(operation: () => Promise<PlanningState>, success: string) {
        await run(async () => {
            try {
                show(await operation());
                setOverlaps([]);
                setMessage(success);
            } catch (reason) {
                const missing = HTTPError.missingBottlenecks(reason);
                if (missing.length) {
                    setAwaited(missing);
                    return;
                }

                if (!HTTPError.isConflict(reason)) {
                    throw reason;
                }

                show(await client.readPlanning(space.id));
                setMessage("規劃剛在另一個視窗、裝置或助理那邊更新，已載入最新內容。請確認後再操作一次。");
            }
        });
    }

    async function publish() {
        if (!state || editor) {
            return;
        }

        setPublishing(true);
        await decide(() => client.savePlanning(space.id, { revision: state.revision, goals, collectionFields }, true), "正式版本已儲存");
        setPublishing(false);
    }

    async function finishBottleneck() {
        await run(async () => {
            setBottlenecks(new BottleneckTimeline(await client.listBottlenecks(space.id)));
            setBottleneckEditor(undefined);
            setAwaited(awaited.slice(1));
        });

        if (awaited.length === 1) {
            await publish();
        }
    }

    function cancelBottleneck() {
        setBottleneckEditor(undefined);
        if (awaited.length) {
            setAwaited([]);
            setError(true);
            setMessage("還沒正式儲存：先寫下瓶頸，再按一次「正式儲存」。");
        }
    }

    async function selectHistory(id: number) {
        await run(async () => {
            setHistory(await client.readVersion(space.id, id));
            setHistoryId(id);
        });
    }

    async function restoreHistory() {
        if (!state || !history || !window.confirm("以此版本建立草稿？此規劃集合將還原，曾移往其他期間的同一目標也會移回。其他正式版本及執行記錄仍保留。")) {
            return;
        }

        await decide(async () => {
            const value = await client.restoreVersion(space.id, history.version.id, state.revision);
            setHistory(undefined);
            setHistoryId(undefined);

            return value;
        }, "歷史版本已還原為草稿");
    }

    if (!state) {
        return <section className="section">{message ? <Notice error>{message}</Notice> : "載入目標規劃…"}</section>;
    }

    const periods = PlanningCalendar.periods(scale, year, month);
    const key = PlanningCalendar.setKey({ scale, period: periods[0].period });
    const version = state.versions.find(item => item.setKey === key);
    const parentTitles = new Map(goals.map(goal => [goal.id, goal.title]));
    const combinedTexts = overlaps.flatMap(overlap => "field" in overlap ? [overlap.name + " · " + (overlap.field ?? "補充說明")] : []);
    const displayed = history?.goals ?? goals;
    const bottleneckTarget = awaited[0] ?? bottleneckEditor;

    return <section className="section">
        <div className="section-heading">
            <div><h2>{space.name} · 目標規劃</h2><p className="muted">依日期配置目標，逐步形成方向與行動。</p></div>
            <strong>{historyId ? "歷史快照" : version ? "正式 v" + version.version : "尚未正式儲存"}</strong>
        </div>
        <fieldset disabled={busy} aria-busy={busy}>
            <div className="tabs" aria-label="規劃尺度">
                {[...scaleLabels].map(([id, label]) => <button key={id} aria-pressed={scale === id} onClick={() => { setScale(id); setHistory(undefined); setHistoryId(undefined); }}>{label}</button>)}
            </div>
            <div className="planning-toolbar">
                <div className="goal-actions">{PlanningCalendar.isDated(scale) && <>
                    <ActionIconButton icon={ActionIcon.Previous} label="上一年" onClick={() => setYear(value => Math.max(1901, value - 1))}/>
                    <label>年份 <input aria-label="年份" type="number" min={1901} max={9990} value={year} onChange={event => { const value = Number(event.target.value); if (value >= 1901 && value <= 9990) { setYear(value); } }}/></label>
                    <ActionIconButton icon={ActionIcon.Next} label="下一年" onClick={() => setYear(value => Math.min(9990, value + 1))}/>
                    {scale === Scale.Day && <select aria-label="月份" value={month} onChange={event => setMonth(Number(event.target.value))}>
                        {Array.from({ length: 12 }, (_unused, index) => <option key={index} value={index + 1}>{index + 1} 月</option>)}
                    </select>}
                </>}</div>
                <select aria-label="版本歷史" value={historyId ?? ""} onChange={event => {
                    if (!event.target.value) {
                        setHistory(undefined);
                        setHistoryId(undefined);
                        return;
                    }
                    void selectHistory(Number(event.target.value));
                }}>
                    <option value="">目前規劃</option>
                    {state.versions.filter(item => item.setKey === key).map(item => <option key={item.id} value={item.id}>v{item.version} · {item.createdAt.slice(0, 10)}</option>)}
                </select>
            </div>
            {history && <><Notice>正在檢視不可變的正式版本。</Notice><button disabled={dirty || !!editor} onClick={restoreHistory}>還原為草稿</button>{history.customFields.map(assignment => <div key={assignment.definition.id}><h3>{assignment.definition.name}</h3>{assignment.definition.fields.map(field => <p key={field.id}>{field.title}：{String(assignment.values.find(answer => answer.fieldId === field.id)?.value ?? "未填寫")}</p>)}</div>)}</>}
            {!history && <details className="planning-editor"><summary>此規劃集合的自訂欄位</summary><AssignmentEditor definitions={definitions} value={collectionFields[key] ?? []} onChange={value => { setCollectionFields(previous => ({ ...previous, [key]: value })); setError(false); setDirty(true); }}/></details>}
            {!history && scale === Scale.SevenYears && <HorizonPanel client={client} spaceId={space.id} date={date} goals={goals} dimensions={state.dimensions} onEditingChange={setHorizonEditing} onOpenGoal={setEditor}/>}
            <div className="planning-board" data-scale={scale}>
                {periods.map(({ period, title }) => <div className="planning-column" key={period ?? title} onDragOver={event => { if (!history) { event.preventDefault(); } }} onDrop={event => {
                    event.preventDefault();
                    if (!history) {
                        move(Number(event.dataTransfer.getData("text/plain")), period);
                    }
                }}>
                    <h3>{title}</h3>
                    {!history && period !== null && BottleneckTimeline.covers(scale) && <BottleneckLine timeline={bottlenecks} target={{ scale, period }} today={LocalClock.today()} onEdit={setBottleneckEditor}/>}
                    {displayed.filter(goal => goal.scale === scale && goal.period === period).sort((a, b) => a.position - b.position || a.id - b.id).map(goal => <article className="goal-card" key={goal.id} draggable={!history && !busy} onDragStart={event => event.dataTransfer.setData("text/plain", String(goal.id))}>
                        <h3>{goal.title}</h3>
                        <p className="muted">{history ? (goal as GoalSnapshot).dimensionName : state.dimensions.find(item => item.id === goal.dimensionId)?.name}</p>
                        {goal.parentId !== null && <p className="muted">上層：{history ? (goal as GoalSnapshot).parentTitle : parentTitles.get(goal.parentId)}</p>}
                        {goal.deadline && <p className="muted">期限：{goal.deadline}{goal.deadlineAt ? " " + LocalClock.display(goal.deadlineAt).slice(11) : ""}</p>}
                        <div className="goal-actions"><LabelBadges labels={history ? (goal as GoalSnapshot).labels ?? [] : state.labels} value={goal.labelIds}/></div>
                        {history && (goal.customFields ?? []).map(assignment => <details key={assignment.definition.id}><summary>{assignment.definition.name}</summary>{assignment.definition.fields.map(field => <p key={field.id}>{field.title}：{String(assignment.values.find(answer => answer.fieldId === field.id)?.value ?? "未填寫")}</p>)}</details>)}
                        {!history && <div className="goal-actions">
                            <ActionIconButton icon={ActionIcon.Edit} label="編輯" onClick={() => setEditor(goal)}/>
                            <button onClick={() => create(null, goal.id)}>＋ 子目標</button>
                        </div>}
                    </article>)}
                    {!history && <button onClick={() => create(period)}>＋ 新增目標</button>}
                </div>)}
            </div>
            {!history && editor && <GoalEditor client={client} spaceId={space.id} key={editor.id} goal={editor} isNew={!goals.some(goal => goal.id === editor.id)} definitions={definitions} goals={goals} dimensions={state.dimensions} labels={state.labels} onDimensionCreated={dimension => setState(previous => previous ? { ...previous, dimensions: [...previous.dimensions, dimension] } : previous)} onSave={saveEditor} onCancel={() => setEditor(undefined)} onRemove={() => {
                if (goals.some(goal => goal.parentId === editor.id)) {
                    return "請先移除或重新配置子目標關聯";
                }

                if (window.confirm("從目前規劃移除此目標？正式歷史仍會保留。")) {
                    updateGoals(goals.filter(goal => goal.id !== editor.id));
                    setEditor(undefined);
                }
            }}/>}
            {bottleneckTarget && <BottleneckDialog client={client} spaceId={space.id} key={bottleneckTarget.scale + ":" + bottleneckTarget.period} target={bottleneckTarget} timeline={bottlenecks}
                goalTitles={goals.filter(goal => goal.scale === bottleneckTarget.scale && goal.period === bottleneckTarget.period).map(goal => goal.title)} onSaved={finishBottleneck} onClose={cancelBottleneck}/>}
            {combinedTexts.length > 0 && <CombinedTextNotice names={combinedTexts} onDismiss={() => setOverlaps([])}/>}
            {overlaps.map((overlap, index) => "otherTitle" in overlap && <Notice error key={index}>「{overlap.name}」在另一個視窗、裝置或助理那邊命名為「{overlap.otherTitle}」，目前採用這裡的名稱。</Notice>)}
            {message && <Notice error={error}>{message}</Notice>}
            <div className="planning-actions">
                <span className="muted" role="status">{publishing ? "正在正式儲存…" : dirty ? error ? "草稿未儲存" : "正在自動儲存草稿…" : state.hasDraft ? "草稿已儲存" : "正式規劃"}</span>
                {dirty && error && <button disabled={Boolean(editor || history)} onClick={saveDraft}>重試自動儲存</button>}
                <button className="primary" disabled={Boolean(editor || history) || dirty || !state.hasDraft} onClick={publish}>{publishing ? "正式儲存中…" : "正式儲存"}</button>
            </div>
        </fieldset>
    </section>;
}

function BottleneckLine({ timeline, target, today, onEdit }: { timeline: BottleneckTimeline; target: BottleneckPeriod; today: string; onEdit: (target: BottleneckPeriod) => void }) {
    const bottleneck = timeline.find(target);
    if (!bottleneck && !BottleneckTimeline.isDue(target, today)) {
        return null;
    }

    return <button type="button" className="bottleneck-line" data-empty={!bottleneck} title={bottleneck?.content} onClick={() => onEdit(target)}>{bottleneck ? "瓶頸：" + bottleneck.content : "＋ 寫下瓶頸"}</button>;
}
