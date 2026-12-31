import { ActionWorkDialog, ActionWorkSummary } from "./ActionWorkDialog.tsx";
import { useEffect, useState } from "react";
import { Completion, AchievementStatus, type Achievement, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot, Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { ExecutionEditor } from "./ExecutionEditor.tsx";
import { Notice } from "./Fields.tsx";
import { Modal } from "./Modal.tsx";
import { CompassActionDialog } from "./CompassActionDialog.tsx";
import { LabelBadges } from "./LabelBadges.tsx";
import { ExecutionRecordDetails } from "./ExecutionRecordDetails.tsx";
import { RecordSaver } from "./RecordSaver.ts";
import { BottleneckTimeline } from "../domain/BottleneckTimeline.ts";
import { DirectGoalAction } from "../domain/DirectGoalAction.ts";

class DailyExecutionReader {
    static async read(client: HTTPClient, spaceId: number, date: string) {
        const [choices, metrics, links, records, schedule, current, bottlenecks] = await Promise.all([
            client.readGoalChoices(spaceId, date), client.listMetrics(spaceId), client.listCompassGoals(spaceId, date),
            client.listExecutions(spaceId, date, date), client.readSchedule(spaceId, date), client.readFocus(spaceId, date), client.listBottlenecks(spaceId),
        ]);

        const plan = choices.plan;
        const available = new Set(choices.ids);

        return { goals: plan.goals, availableGoals: plan.goals.filter(goal => available.has(goal.id)), dimensions: plan.dimensions, labels: plan.labels, focus: current.focus, bottleneck: new BottleneckTimeline(bottlenecks).current(date), metrics, links, records, schedule };
    }
}

type DailyExecutionSnapshot = Awaited<ReturnType<typeof DailyExecutionReader.read>>;
export type DailyExecutionData = DailyExecutionSnapshot & { error: string; revision: number; refresh: (saved?: ExecutionRecord) => void };

export function useDailyExecutions(client: HTTPClient, spaces: Space[], date: string, externalRevision: number) {
    const [snapshots, setSnapshots] = useState(new Map<number, DailyExecutionSnapshot>());
    const [error, setError] = useState("");
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        let active = true;

        Promise.all(spaces.map(async space => [space.id, await DailyExecutionReader.read(client, space.id, date)] as const)).then(entries => {
            if (active) {
                setSnapshots(new Map(entries));
                setError("");
            }
        }).catch(reason => {
            console.error("Daily execution load failed", reason);
            if (active) {
                setError("無法讀取目標或執行記錄");
            }
        });

        return () => { active = false; };
    }, [client, spaces, date, revision, externalRevision]);

    function refresh() {
        setRevision(previous => previous + 1);
    }

    // Saved content is shown at once; the following read brings in any other changes.
    function applySaved(spaceId: number, saved: ExecutionRecord) {
        setSnapshots(previous => {
            const snapshot = previous.get(spaceId)!;
            return new Map(previous).set(spaceId, { ...snapshot, records: snapshot.records.map(record => record.id === saved.id ? saved : record) });
        });
    }

    const data = new Map<number, DailyExecutionData>([...snapshots].map(([id, snapshot]) => [id, { ...snapshot, error, revision: revision + externalRevision, refresh: (saved?: ExecutionRecord) => {
        if (saved) {
            applySaved(id, saved);
        }

        refresh();
    } }]));
    return { data, error, refresh, revision: revision + externalRevision };
}

export function GoalProgress({ client, spaceId, goal, date, revision }: {
    client: HTTPClient; spaceId: number; goal: GoalSnapshot; date: string; revision: number;
}) {
    const [results, setResults] = useState<Achievement[]>([]);
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;

        client.readAchievement(spaceId, goal.id, date).then(value => {
            if (active) {
                setResults(value);
                setError(false);
            }
        }).catch(reason => {
            console.error("Achievement read failed", reason);
            if (active) {
                setError(true);
            }
        });
        return () => { active = false; };
    }, [client, spaceId, goal.id, date, revision]);

    const statuses = {
        [AchievementStatus.Missing]: "尚無資料", [AchievementStatus.Pending]: "進行中",
        [AchievementStatus.Achieved]: "已達成", [AchievementStatus.NotAchieved]: "未達成",
    };
    return <>{error && <small>達成情況讀取失敗</small>}{results.map((result, index) => <p className="muted" key={index}>
        {result.actual ?? "—"} / {result.target.threshold} {result.unit} · {statuses[result.status]}
        <br/>{result.from} 至 {result.to}
    </p>)}</>;
}

/** Sends only the tick, so notes and labels added elsewhere stay as they are. */
function toggleCompletion(client: HTTPClient, spaceId: number, record: ExecutionRecord) {
    const completion = record.completion === Completion.Done ? null : Completion.Done;

    return new RecordSaver(client, spaceId, record.date, record.id).saveRecord({ base: record, value: { ...record, completion } });
}

export function CompassExecution({ client, spaceId, date, itemId, itemLabel, itemDimensionId, data, onCore }: {
    client: HTTPClient; spaceId: number; date: string; itemId: number; itemLabel: string; itemDimensionId: number;
    data: DailyExecutionData; onCore: (goal: GoalSnapshot) => Promise<void>;
}) {
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState<{ objectiveId?: number; record?: ExecutionRecord }>();
    const [working, setWorking] = useState<{ title: string; objectiveId?: number; record?: ExecutionRecord }>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const links = data.links.filter(link => link.itemId === itemId);
    const records = data.records.filter(record => record.compassItemIds.includes(itemId));

    async function run(operation: () => Promise<unknown>) {
        setBusy(true);
        setError("");
        try {
            await operation();
            data.refresh();
        } catch (reason) {
            console.error("Compass operation failed", reason);
            setError("操作未完成，請重試。");
        } finally {
            setBusy(false);
        }
    }

    async function ensureDirectAction(goal: GoalSnapshot) {
        await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: goal.id });
        const action = DirectGoalAction.find(await client.listExecutions(spaceId, date, date), goal.id);

        if (!action) {
            throw new Error("Direct daily action not found");
        }

        return action;
    }

    async function toggle(record: ExecutionRecord) {
        await run(() => toggleCompletion(client, spaceId, record));
    }

    async function pin(record: ExecutionRecord) {
        await run(async () => {
            const current = data.goals.find(goal => goal.id === (record.dailyObjectiveId ?? record.directObjectiveId));
            const parent = data.goals.find(goal => goal.id === record.objectiveIds[0]);
            const goal = current ?? await client.createDailyGoal(spaceId, {
                date, title: record.title || "今日行動", parentId: parent?.id ?? null,
                dimensionId: itemDimensionId, executionId: record.id,
            });
            await onCore(goal);
        });
    }

    return <div className="compass-execution">
        {links.map(link => {
            const goal = data.goals.find(item => item.id === link.objectiveId);
            const isCore = data.focus?.objectiveId === link.objectiveId;
            const direct = DirectGoalAction.find(data.records, link.objectiveId);
            const matching = direct ?? (goal ? DirectGoalAction.legacyCandidates(data.records, goal, itemId)[0] : undefined);
            return <div className="compass-task" key={link.id} data-core={isCore}>
                <input type="checkbox" aria-label={"完成 " + (goal?.title ?? "目標")} checked={matching?.completion === Completion.Done} disabled={busy || !goal} onChange={() => {
                    if (direct) {
                        void toggle(direct);
                    } else if (goal) {
                        void run(async () => {
                            const action = await ensureDirectAction(goal);
                            await toggleCompletion(client, spaceId, action);
                        });
                    }
                }}/>
                <div className="compass-task-body" data-done={matching?.completion === Completion.Done}><strong>{matching?.title ?? goal?.title ?? "歷史目標 #" + link.objectiveId}</strong>{matching && goal && matching.title !== goal.title && <small className="task-parent">{goal.title}</small>}{goal && <GoalProgress client={client} spaceId={spaceId} goal={goal} date={date} revision={data.revision}/>}<ExecutionRecordDetails record={matching} title={goal?.title ?? "目標"} metrics={data.metrics} labels={data.labels}/></div>
                {goal && <button type="button" className="task-star" aria-label={(isCore ? "取消核心目標：" : "設為核心目標：") + goal.title} aria-pressed={isCore} disabled={busy} title={isCore ? "取消今日核心目標" : "設為今日核心目標"} onClick={() => run(() => onCore(goal))}>{isCore ? "★" : "☆"}</button>}
                <button type="button" className="icon-button task-detail" title="工作狀態與記錄" aria-label="工作狀態與記錄" onClick={() => {
                    if (direct) {
                        setWorking({ title: direct.title, record: direct, objectiveId: link.objectiveId });
                    } else if (goal) {
                        void run(async () => {
                            const action = await ensureDirectAction(goal);
                            setWorking({ title: action.title, record: action, objectiveId: goal.id });
                        });
                    }
                }} disabled={busy || !goal}>···</button>
                <button type="button" className="icon-button task-detail" title="解除目標關聯" aria-label="解除目標關聯" disabled={busy} onClick={() => run(() => client.unlinkCompassGoal(spaceId, link.id))}>×</button>
            </div>;
        })}
        {records.filter(record => !links.some(link => {
            const goal = data.goals.find(item => item.id === link.objectiveId);
            return record.directObjectiveId === link.objectiveId || (goal && !DirectGoalAction.find(data.records, goal.id) &&
                DirectGoalAction.legacyCandidates([record], goal, itemId).length > 0);
        })).map(record => {
            const objectiveId = record.dailyObjectiveId ?? record.directObjectiveId;
            const isCore = objectiveId != null && data.focus?.objectiveId === objectiveId;
            const parents = record.objectiveIds.filter(id => id !== record.dailyObjectiveId).map(id => data.goals.find(goal => goal.id === id)?.title).filter(Boolean);
            return <div className="compass-task" key={record.id} data-core={isCore}>
                {record.checklist && <input type="checkbox" aria-label={"完成 " + record.title} checked={record.completion === Completion.Done} disabled={busy} onChange={() => toggle(record)}/>}
                <div className="compass-task-body" data-done={record.checklist && record.completion === Completion.Done}>
                    <span>{record.title || "執行記錄"}</span>
                    {parents.length > 0 && <small className="task-parent" title={parents.join("、")}>{parents.join("、")}</small>}
                    <ExecutionRecordDetails record={record} title={record.title || "執行記錄"} metrics={data.metrics} labels={data.labels}/>
                </div>
                {record.checklist && <button type="button" className="task-star" aria-pressed={isCore} aria-label={(isCore ? "取消核心目標：" : "設為核心目標：") + record.title} title={isCore ? "取消今日核心目標" : "設為今日核心目標"} disabled={busy} onClick={() => pin(record)}>{isCore ? "★" : "☆"}</button>}
                {!record.isCheckIn && <button type="button" className="icon-button task-detail" title="編輯記錄" aria-label={"編輯 " + record.title} onClick={() => record.checklist ? setWorking({ title: record.title, record }) : setEditing({ record })}>···</button>}
                <button type="button" className="icon-button task-detail" title="移除此格引用" aria-label="移除此格引用" disabled={busy} onClick={() => run(() => client.unlinkCompassExecution(spaceId, itemId, record.id))}>×</button>
            </div>;
        })}
        <button type="button" className="compass-add" onClick={() => setAdding(true)}>＋ 新增目標／行動</button>
        {working && <ActionWorkDialog client={client} spaceId={spaceId} date={date} itemId={itemId} labels={data.labels} {...working} onSaved={data.refresh} onClose={() => setWorking(undefined)} onDetails={() => { setEditing(working); setWorking(undefined); }}/>}
        {adding && <CompassActionDialog client={client} spaceId={spaceId} date={date} itemId={itemId} itemLabel={itemLabel} itemDimensionId={itemDimensionId} goals={data.availableGoals} dimensions={data.dimensions} labels={data.labels} links={links} records={data.records} onSaved={data.refresh} onClose={() => setAdding(false)}/>}
        {editing && <Modal title="執行記錄" onClose={() => setEditing(undefined)}><ExecutionEditor client={client} spaceId={spaceId} date={date} itemId={itemId} objectiveId={editing.objectiveId} goals={data.goals} availableGoals={data.availableGoals} labels={data.labels} metrics={data.metrics} record={editing.record} onSaved={record => { setEditing(undefined); data.refresh(record); }} onCancel={() => setEditing(undefined)}/></Modal>}
        {error && <Notice error>{error}</Notice>}
    </div>;
}

/** What the day holds outside the compass cells. */
export class UnassignedExecutions {
    static records({ records }: DailyExecutionData) {
        return records.filter(record => record.compassItemIds.length === 0);
    }

    static schedule({ schedule, links, records }: DailyExecutionData) {
        const placed = records.filter(record => record.compassItemIds.length > 0);

        return schedule.filter(goal => !links.some(link => link.objectiveId === goal.id) && !placed.some(record => record.dailyObjectiveId === goal.id || record.directObjectiveId === goal.id));
    }

    static exist(data: DailyExecutionData) {
        return UnassignedExecutions.records(data).length > 0 || UnassignedExecutions.schedule(data).length > 0;
    }
}

export function DailyExecutionList({ client, spaceId, spaceName, date, data, onCore }: {
    client: HTTPClient; spaceId: number; spaceName: string; date: string; data: DailyExecutionData; onCore: (goal: GoalSnapshot) => Promise<void>;
}) {
    const [editing, setEditing] = useState<{ objectiveId?: number; record?: ExecutionRecord }>();
    const [working, setWorking] = useState<{ title: string; objectiveId?: number; record?: ExecutionRecord }>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function remove(id: number) {
        if (!window.confirm("刪除此實際記錄及相關量測？各處引用與達成情況會同步更新。")) {
            return;
        }
        setBusy(true);
        setError("");
        try {
            await client.deleteExecution(spaceId, id);
            data.refresh();
        } catch (reason) {
            console.error("Execution deletion failed", reason);
            setError("未能刪除記錄");
        } finally {
            setBusy(false);
        }
    }

    const unassignedRecords = UnassignedExecutions.records(data);
    const unassignedSchedule = UnassignedExecutions.schedule(data);

    async function pin(goal: GoalSnapshot) {
        setBusy(true);
        setError("");
        try {
            await onCore(goal);
        } catch (reason) {
            console.error("Core selection failed", reason);
            setError("核心目標未儲存");
        } finally {
            setBusy(false);
        }
    }

    return <div className="space-execution-list">
        <h3>{spaceName}</h3>
        {data.error && <Notice error>{data.error}</Notice>}
        {unassignedSchedule.map(goal => <article className="goal-card" key={goal.id}><div className="compass-task"><strong className="compass-task-body">{goal.title}</strong><button type="button" className="task-star" aria-label={(data.focus?.objectiveId === goal.id ? "取消核心目標：" : "設為核心目標：") + goal.title} aria-pressed={data.focus?.objectiveId === goal.id} disabled={busy} onClick={() => pin(goal)}>{data.focus?.objectiveId === goal.id ? "★" : "☆"}</button></div>
            <GoalProgress client={client} spaceId={spaceId} goal={goal} date={date} revision={data.revision}/>
            <button type="button" disabled={!!editing} onClick={() => setWorking({ title: goal.title, objectiveId: goal.id, record: DirectGoalAction.find(data.records, goal.id) ?? data.records.find(record => record.checklist && record.objectiveIds.includes(goal.id) && record.title === goal.title) })}>工作狀態與記錄</button>
        </article>)}
        {unassignedRecords.map(record => <article className="goal-card" key={record.id}><strong>{record.title || record.objectiveIds.map(id => data.goals.find(goal => goal.id === id)?.title).filter(Boolean).join("、") || "自由記錄"}</strong><p>{record.content}</p><div className="record-indicators"><LabelBadges labels={data.labels} value={record.labelIds}/></div><ActionWorkSummary record={record}/>{record.checklist && <label className="check-field"><input type="checkbox" checked={record.completion === Completion.Done} disabled={busy} onChange={async () => { setBusy(true); try { await toggleCompletion(client, spaceId, record); data.refresh(); } catch (reason) { console.error("Checklist update failed", reason); setError("未能更新完成狀態"); } finally { setBusy(false); } }}/>完成</label>}{!record.isCheckIn && <div className="goal-actions"><button type="button" disabled={busy || !!editing} onClick={() => record.checklist ? setWorking({ title: record.title, record }) : setEditing({ record })}>工作狀態與記錄</button><button type="button" disabled={busy || !!editing} onClick={() => remove(record.id)}>刪除記錄</button></div>}</article>)}
        {error && <Notice error>{error}</Notice>}
        {editing && <Modal title="執行記錄" onClose={() => setEditing(undefined)}><ExecutionEditor client={client} spaceId={spaceId} date={date} objectiveId={editing.objectiveId} goals={data.goals} availableGoals={data.availableGoals} labels={data.labels} metrics={data.metrics} record={editing.record} onSaved={record => { setEditing(undefined); data.refresh(record); }} onCancel={() => setEditing(undefined)}/></Modal>}
        {working && <ActionWorkDialog client={client} spaceId={spaceId} date={date} labels={data.labels} {...working} onSaved={data.refresh} onClose={() => setWorking(undefined)} onDetails={() => { setEditing(working); setWorking(undefined); }}/>}
        <button type="button" onClick={() => setEditing({})}>＋ 新增執行記錄</button>
    </div>;
}
