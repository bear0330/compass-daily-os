import { useEffect, useState } from "react";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import type { Goal, PlanningState } from "../shared/PlanningContracts.ts";
import type { ExecutionRecord, Metric } from "../shared/ExecutionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { ExecutionEditor } from "./ExecutionEditor.tsx";
import { ExecutionRecordDetails } from "./ExecutionRecordDetails.tsx";
import { LocalClock } from "./LocalClock.ts";
import { Notice } from "./Fields.tsx";

export function GoalExecutionHistory({ client, spaceId, goal }: { client: HTTPClient; spaceId: number; goal: Goal }) {
    const [open, setOpen] = useState(false);

    return <section>
        <button type="button" onClick={() => setOpen(previous => !previous)} aria-expanded={open}>目標執行記錄</button>
        {open && <GoalExecutionList client={client} spaceId={spaceId} goal={goal}/>}
    </section>;
}

function GoalExecutionList({ client, spaceId, goal }: { client: HTTPClient; spaceId: number; goal: Goal }) {
    const today = LocalClock.display(new Date().toISOString()).slice(0, 10);
    const bounds = PlanningCalendar.goalBounds(goal) ?? [PlanningCalendar.addDays(today, -30), today];

    const [from, setFrom] = useState(bounds[0]);
    const [to, setTo] = useState(bounds[1]);
    const [date, setDate] = useState(today < bounds[0] ? bounds[0] : today > bounds[1] ? bounds[1] : today);
    const [plan, setPlan] = useState<PlanningState>();
    const [metrics, setMetrics] = useState<Metric[]>([]);
    const [records, setRecords] = useState<ExecutionRecord[]>([]);
    const [adding, setAdding] = useState(false);
    const [revision, setRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");

        if (!from || !to || from > to) {
            setLoading(false);
            return () => { active = false; };
        }

        Promise.all([client.readPlanning(spaceId, false), client.listMetrics(spaceId), client.listExecutions(spaceId, from, to, goal.id)]).then(([published, definitions, events]) => {
            if (active) {
                setPlan(published);
                setMetrics(definitions);
                setRecords(events);
                setLoading(false);
            }
        }).catch(reason => {
            console.error("Goal execution history read failed", reason);
            if (active) {
                setError("執行記錄讀取失敗");
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [client, spaceId, goal.id, from, to, revision]);

    const published = plan?.goals.find(item => item.id === goal.id);
    const validRange = Boolean(from && to && from <= to);

    return <div className="planning-editor">
        <p className="muted">執行事件獨立儲存，正式目標的規劃版本保持不變。</p>
        <div className="planning-form-grid">
            <label className="field">記錄起日<input type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
            <label className="field">記錄迄日<input type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
        </div>
        {!validRange && <Notice error>請選擇有效日期範圍。</Notice>}
        {error && <Notice error>{error}</Notice>}
        {loading && <p>讀取執行記錄…</p>}
        {!loading && validRange && !error && <>
            {records.length === 0 && <p className="muted">此期間尚無執行記錄。</p>}
            {records.map(record => <article className="goal-card" key={record.id}>
                <strong>{record.title || "執行記錄"}</strong>
                <p className="muted">{record.date} · {record.effortMinutes === null ? "時間待補充" : record.effortMinutes + " 分鐘"}</p>
                <ExecutionRecordDetails record={record} title={record.title || "執行記錄"} metrics={metrics}/>
            </article>)}
            {published && !adding && <button type="button" onClick={() => setAdding(true)}>＋ 新增目標執行記錄</button>}
            {!published && <p className="muted">正式儲存目標後即可新增執行記錄。</p>}
        </>}
        {adding && published && plan && <>
            <label className="field">執行日期<input type="date" value={date} onChange={event => setDate(event.target.value)}/></label>
            {date && <ExecutionEditor key={date} client={client} spaceId={spaceId} date={date} objectiveId={goal.id} requiredObjectiveId={goal.id} goals={plan.goals} availableGoals={plan.goals} labels={plan.labels} metrics={metrics} onCancel={() => setAdding(false)} onSaved={record => {
                setAdding(false);
                setFrom(previous => record.date < previous ? record.date : previous);
                setTo(previous => record.date > previous ? record.date : previous);
                setRevision(previous => previous + 1);
            }}/>}
        </>}
    </div>;
}
