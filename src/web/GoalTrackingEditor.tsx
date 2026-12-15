import { useEffect, useState } from "react";
import { Aggregate, Comparison, EvaluationPeriod, type Metric, type Target, type Schedule } from "../shared/ExecutionContracts.ts";
import type { Goal } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

const aggregateLabels = {
    [Aggregate.Count]: "完成次數", [Aggregate.Sum]: "數值加總", [Aggregate.Average]: "數值平均",
    [Aggregate.Latest]: "最近數值", [Aggregate.Completion]: "最後完成狀態",
};
const periodLabels = {
    [EvaluationPeriod.Day]: "日", [EvaluationPeriod.Week]: "週", [EvaluationPeriod.Month]: "月",
    [EvaluationPeriod.Year]: "年", [EvaluationPeriod.Custom]: "自訂期間",
};
const comparisonLabels = {
    [Comparison.AtLeast]: "至少", [Comparison.AtMost]: "至多", [Comparison.Range]: "範圍",
};

export function GoalTrackingEditor({ client, spaceId, goalId, goals, targets, schedule, onTargets, onSchedule }: {
    client: HTTPClient; spaceId: number; goalId: number; goals: Goal[]; targets: Target[]; schedule: Schedule | null;
    onTargets: (targets: Target[]) => void; onSchedule: (schedule: Schedule | null) => void;
}) {
    const [metrics, setMetrics] = useState<Metric[]>([]);
    const [name, setName] = useState("");
    const [unit, setUnit] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        client.listMetrics(spaceId).then(setMetrics).catch(reason => {
            console.error("Metric load failed", reason);
            setError("無法讀取指標");
        });
    }, [client, spaceId]);

    async function createMetric() {
        setBusy(true);
        setError("");
        try {
            const metric = await client.createMetric(spaceId, name, unit);
            setMetrics(previous => [...previous, metric]);
            setName("");
            setUnit("");
        } catch (reason) {
            console.error("Metric create failed", reason);
            setError("指標未建立");
        } finally {
            setBusy(false);
        }
    }

    function update(index: number, patch: Partial<Target>) {
        onTargets(targets.map((target, position) => position === index ? { ...target, ...patch } : target));
    }

    return <details className="planning-editor" open={!!targets.length || !!schedule}>
        <summary>執行頻率與達成條件（選填）</summary>
        <label className="check-field"><input type="checkbox" checked={schedule !== null} onChange={event => onSchedule(event.target.checked ? { weekdays: [], dates: [], from: null, to: null } : null)}/>設定預定執行日期</label>
        {schedule && <>
            <div className="goal-actions">{["一", "二", "三", "四", "五", "六", "日"].map((day, index) => <label key={day} className="check-field"><input type="checkbox" checked={schedule.weekdays.includes(index + 1)} onChange={event => onSchedule({ ...schedule, weekdays: event.target.checked ? [...schedule.weekdays, index + 1] : schedule.weekdays.filter(value => value !== index + 1) })}/>週{day}</label>)}</div>
            <div className="planning-form-grid">
                <label className="field">開始日期<input type="date" value={schedule.from ?? ""} onChange={event => onSchedule({ ...schedule, from: event.target.value || null })}/></label>
                <label className="field">結束日期<input type="date" value={schedule.to ?? ""} onChange={event => onSchedule({ ...schedule, to: event.target.value || null })}/></label>
            </div>
            <label className="field">額外指定日期<input type="date" value="" onChange={event => { if (event.target.value && !schedule.dates.includes(event.target.value)) { onSchedule({ ...schedule, dates: [...schedule.dates, event.target.value] }); } }}/></label>
            {schedule.dates.map(date => <button type="button" key={date} onClick={() => onSchedule({ ...schedule, dates: schedule.dates.filter(value => value !== date) })}>{date} ×</button>)}
        </>}
        <h3>共用指標</h3>
        <div className="goal-actions"><input placeholder="例如睡眠時數" aria-label="指標名稱" value={name} onChange={event => setName(event.target.value)}/><input placeholder="例如小時" aria-label="指標單位" value={unit} onChange={event => setUnit(event.target.value)}/><button disabled={busy || !name.trim() || !unit.trim()} onClick={createMetric}>新增指標</button></div>
        <h3>達成條件</h3>
        {targets.map((target, index) => <div className="goal-card" key={index}>
            <div className="planning-form-grid">
                <label className="field">彙總方式<select value={target.aggregate} onChange={event => {
                    const aggregate = Number(event.target.value) as Aggregate;
                    const direct = aggregate === Aggregate.Count || aggregate === Aggregate.Completion;
                    update(index, { aggregate, metricId: direct ? null : metrics[0]?.id ?? null });
                }}>{Object.entries(aggregateLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                {target.aggregate !== Aggregate.Count && target.aggregate !== Aggregate.Completion && <label className="field">共用指標<select value={target.metricId ?? ""} onChange={event => update(index, { metricId: event.target.value ? Number(event.target.value) : null })}><option value="">選擇指標</option>{metrics.map(metric => <option key={metric.id} value={metric.id}>{metric.name}（{metric.unit}）</option>)}</select></label>}
                <label className="field">評估週期<select value={target.period} onChange={event => update(index, { period: Number(event.target.value) as EvaluationPeriod })}>{Object.entries(periodLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                <label className="field">比較方式<select value={target.comparison} onChange={event => update(index, { comparison: Number(event.target.value) as Comparison })}>{Object.entries(comparisonLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
                <label className="field">目標值<input type="number" step="any" value={target.threshold} onChange={event => update(index, { threshold: Number(event.target.value) })}/></label>
                {target.comparison === Comparison.Range && <label className="field">上限<input type="number" step="any" value={target.upper ?? ""} onChange={event => update(index, { upper: event.target.value === "" ? null : Number(event.target.value) })}/></label>}
                {target.period === EvaluationPeriod.Custom && <>
                    <label className="field">起日<input type="date" value={target.from ?? ""} onChange={event => update(index, { from: event.target.value || null })}/></label>
                    <label className="field">迄日<input type="date" value={target.to ?? ""} onChange={event => update(index, { to: event.target.value || null })}/></label>
                </>}
            </div>
            <label className="field">限定資料來源（選填，可多選）<select multiple value={(target.sourceObjectiveIds ?? []).map(String)} onChange={event => update(index, { sourceObjectiveIds: Array.from(event.target.selectedOptions, option => Number(option.value)) })}>{goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title || "目前目標"}{goal.id === goalId ? "（自身）" : ""}</option>)}{!goals.some(goal => goal.id === goalId) && <option value={goalId}>目前目標</option>}</select><small>未選擇時，完成次數使用自身事件，數值使用同空間共用指標。</small></label>
            <button onClick={() => onTargets(targets.filter((_target, position) => position !== index))}>移除條件</button>
        </div>)}
        <button onClick={() => onTargets([...targets, { metricId: null, aggregate: Aggregate.Count, period: EvaluationPeriod.Week, comparison: Comparison.AtLeast, threshold: 1, upper: null, from: null, to: null }])}>＋ 新增達成條件</button>
        {error && <Notice error>{error}</Notice>}
    </details>;
}
