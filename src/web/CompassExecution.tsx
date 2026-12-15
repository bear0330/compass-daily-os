import { useEffect, useState } from "react";
import { Completion, AchievementStatus, type Achievement, type CompassGoal, type ExecutionRecord, type Metric } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { ExecutionEditor } from "./ExecutionEditor.tsx";
import { Notice } from "./Fields.tsx";

export function useDailyExecution(client: HTTPClient, spaceId: number, date: string, externalRevision: number) {
    const [goals, setGoals] = useState<GoalSnapshot[]>([]);
    const [metrics, setMetrics] = useState<Metric[]>([]);
    const [links, setLinks] = useState<CompassGoal[]>([]);
    const [records, setRecords] = useState<ExecutionRecord[]>([]);
    const [schedule, setSchedule] = useState<GoalSnapshot[]>([]);
    const [error, setError] = useState("");
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        let active = true;
        Promise.all([client.readPlanning(spaceId, false), client.listMetrics(spaceId), client.listCompassGoals(spaceId, date), client.listExecutions(spaceId, date, date), client.readSchedule(spaceId, date)]).then(([plan, measures, references, events, planned]) => {
            if (!active) {
                return;
            }
            setGoals(plan.goals);
            setMetrics(measures);
            setLinks(references);
            setRecords(events);
            setSchedule(planned);
            setError("");
        }).catch(reason => {
            console.error("Daily execution load failed", reason);
            if (active) {
                setError("無法讀取目標或執行記錄");
            }
        });
        return () => { active = false; };
    }, [client, spaceId, date, revision, externalRevision]);

    function refresh() {
        setRevision(previous => previous + 1);
    }

    return { goals, metrics, links, records, schedule, error, revision: revision + externalRevision, refresh };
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

export function CompassExecution({ client, spaceId, date, itemId, data }: {
    client: HTTPClient; spaceId: number; date: string; itemId: number; data: ReturnType<typeof useDailyExecution>;
}) {
    const [expanded, setExpanded] = useState(false);
    const [selected, setSelected] = useState("");
    const [selectedRecord, setSelectedRecord] = useState("");
    const [editing, setEditing] = useState<{ objectiveId?: number; record?: ExecutionRecord }>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const links = data.links.filter(link => link.itemId === itemId);
    const records = data.records.filter(record => record.compassItemIds.includes(itemId));

    async function changeLink(id?: number) {
        setBusy(true);
        setError("");
        try {
            if (id === undefined) {
                await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: Number(selected) });
                setSelected("");
            } else {
                await client.unlinkCompassGoal(spaceId, id);
            }
            data.refresh();
        } catch (reason) {
            console.error("Compass link failed", reason);
            setError("目標關聯未儲存");
        } finally {
            setBusy(false);
        }
    }

    async function changeRecordLink(executionId: number, attach: boolean) {
        setBusy(true);
        setError("");
        try {
            if (attach) {
                await client.linkCompassExecution(spaceId, itemId, executionId);
                setSelectedRecord("");
            } else {
                await client.unlinkCompassExecution(spaceId, itemId, executionId);
            }
            data.refresh();
        } catch (reason) {
            console.error("Execution reference failed", reason);
            setError("執行記錄關聯未儲存");
        } finally {
            setBusy(false);
        }
    }

    return <div className="compass-execution">
        {links.map(link => {
            const goal = data.goals.find(item => item.id === link.objectiveId);
            return <article className="goal-card" key={link.id}>
                <strong>{goal?.title ?? "歷史目標 #" + link.objectiveId}</strong>
                {goal && <GoalProgress client={client} spaceId={spaceId} goal={goal} date={date} revision={data.revision}/>}
                <div className="goal-actions"><button type="button" disabled={busy || !!editing} onClick={() => setEditing({ objectiveId: link.objectiveId })}>記錄執行</button><button type="button" disabled={busy} onClick={() => changeLink(link.id)}>解除關聯</button></div>
            </article>;
        })}
        {records.map(record => <article className="goal-card" key={record.id}>
            <strong>{record.title || "執行記錄"}</strong>
            <p>{record.content}</p>
            <p className="muted">{record.completion === Completion.Done ? "已完成" : record.completion === Completion.NotDone ? "未完成" : "自由記錄"}</p>
            {record.measurements.map((log, index) => <p key={index}>{data.metrics.find(metric => metric.id === log.metricId)?.name}：{log.value} {data.metrics.find(metric => metric.id === log.metricId)?.unit}</p>)}
            <div className="goal-actions">{!record.isCheckIn && <button type="button" disabled={!!editing} onClick={() => setEditing({ record })}>編輯記錄</button>}<button type="button" disabled={busy} onClick={() => changeRecordLink(record.id, false)}>移除此格引用</button></div>
        </article>)}
        {!editing && <button type="button" className="compass-add" aria-expanded={expanded} onClick={() => setExpanded(previous => !previous)}>{expanded ? "− 收合" : "＋ 目標／記錄"}</button>}
        {editing ? <ExecutionEditor client={client} spaceId={spaceId} date={date} itemId={itemId} objectiveId={editing.objectiveId} goals={data.goals} metrics={data.metrics} record={editing.record} onSaved={() => { setEditing(undefined); data.refresh(); }} onCancel={() => setEditing(undefined)}/> : expanded && <div className="compass-add-panel">
            <label className="field">關聯目標<select value={selected} onChange={event => setSelected(event.target.value)}>
                <option value="">選擇正式目標</option>
                {data.goals.filter(goal => !links.some(link => link.objectiveId === goal.id)).map(goal => <option value={goal.id} key={goal.id}>{goal.title}</option>)}
            </select></label>
            <div className="goal-actions"><button type="button" disabled={!selected || busy} onClick={() => changeLink()}>加入目標</button><button type="button" onClick={() => setEditing({})}>＋ 自由記錄</button></div>
            {data.records.some(record => !record.compassItemIds.includes(itemId)) && <><label className="field">引用已有執行記錄<select value={selectedRecord} onChange={event => setSelectedRecord(event.target.value)}><option value="">選擇今日記錄</option>{data.records.filter(record => !record.compassItemIds.includes(itemId)).map(record => <option key={record.id} value={record.id}>{record.title || record.content.slice(0, 60) || "記錄 #" + record.id}</option>)}</select></label><button type="button" disabled={!selectedRecord || busy} onClick={() => changeRecordLink(Number(selectedRecord), true)}>引用記錄</button></>}
        </div>}
        {error && <Notice error>{error}</Notice>}
    </div>;
}

export function DailyExecutionList({ client, spaceId, date, data }: {
    client: HTTPClient; spaceId: number; date: string; data: ReturnType<typeof useDailyExecution>;
}) {
    const [editing, setEditing] = useState<{ objectiveId?: number; record?: ExecutionRecord }>();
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
    return <section className="section">
        <h2>今日執行安排與記錄</h2>
        {data.error && <Notice error>{data.error}</Notice>}
        {data.schedule.map(goal => <article className="goal-card" key={goal.id}><strong>{goal.title}</strong>
            <GoalProgress client={client} spaceId={spaceId} goal={goal} date={date} revision={data.revision}/>
            <button type="button" disabled={!!editing} onClick={() => setEditing({ objectiveId: goal.id })}>記錄執行</button>
        </article>)}
        {data.records.map(record => <article className="goal-card" key={record.id}><strong>{record.title || record.objectiveIds.map(id => data.goals.find(goal => goal.id === id)?.title).filter(Boolean).join("、") || "自由記錄"}</strong><p>{record.content}</p>{!record.isCheckIn && <div className="goal-actions"><button type="button" disabled={busy || !!editing} onClick={() => setEditing({ record })}>編輯記錄</button><button type="button" disabled={busy || !!editing} onClick={() => remove(record.id)}>刪除記錄</button></div>}</article>)}
        {error && <Notice error>{error}</Notice>}
        {editing ? <ExecutionEditor client={client} spaceId={spaceId} date={date} objectiveId={editing.objectiveId} goals={data.goals} metrics={data.metrics} record={editing.record} onSaved={() => { setEditing(undefined); data.refresh(); }} onCancel={() => setEditing(undefined)}/> : <button type="button" onClick={() => setEditing({})}>＋ 新增執行記錄</button>}
    </section>;
}
