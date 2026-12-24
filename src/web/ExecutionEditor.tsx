import { useState } from "react";
import { Completion, type ExecutionInput, type ExecutionRecord, type Metric } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot, Label } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import type { Draft } from "./DraftSaver.ts";
import { RecordSaver } from "./RecordSaver.ts";
import { CombinedTextNotice, ExecutionNoteField, Notice } from "./Fields.tsx";
import { SearchableMultiSelect } from "./SearchableMultiSelect.tsx";
import { LabelPicker } from "./LabelPicker.tsx";
import { GoalOptions } from "./GoalOptions.ts";

export function ExecutionEditor({ client, spaceId, date, itemId, objectiveId, requiredObjectiveId, goals, availableGoals, labels, metrics, record, onSaved, onCancel }: {
    client: HTTPClient; spaceId: number; date: string; itemId?: number; objectiveId?: number; requiredObjectiveId?: number;
    goals: GoalSnapshot[]; availableGoals: GoalSnapshot[]; labels: Label[]; metrics: Metric[]; record?: ExecutionRecord;
    onSaved: (record: ExecutionRecord) => void; onCancel: () => void;
}) {
    const [draft, setDraft] = useState<Draft<ExecutionInput>>(() => {
        const initial = record ?? {
            date, title: "", content: "", completion: null, objectiveIds: objectiveId ? [objectiveId] : [],
            measurements: [], compassItemIds: itemId ? [itemId] : [],
        };

        return { base: initial, value: initial };
    });
    const { value } = draft;
    const [combined, setCombined] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    function update<K extends keyof ExecutionInput>(key: K, next: ExecutionInput[K]) {
        setDraft(previous => ({ ...previous, value: { ...previous.value, [key]: next } }));
    }

    async function save() {
        setBusy(true);
        setError("");

        try {
            if (!record) {
                onSaved(await client.createExecution(spaceId, value));
                return;
            }

            const result = await new RecordSaver(client, spaceId, record.date, record.id).saveRecord(draft);
            if ("draft" in result) {
                setDraft(result.draft);
                setCombined(true);
                return;
            }

            onSaved(result.saved);
        } catch (reason) {
            console.error("Execution save failed", reason);
            setDraft(previous => ({ ...previous, attempted: draft.value }));
            setError("記錄未儲存，請確認內容與數值");
        } finally {
            setBusy(false);
        }
    }

    return <fieldset disabled={busy} className="execution-editor">
        <label className="field">行動名稱<input value={value.title} onChange={event => update("title", event.target.value)}/></label>
        <ExecutionNoteField label="執行結果／備註" value={value.content} onChange={content => update("content", content)}/>
        {value.checklist ? <label className="check-field"><input type="checkbox" checked={value.completion === Completion.Done} onChange={event => update("completion", event.target.checked ? Completion.Done : null)}/>已完成</label> : <label className="field">完成狀態<select value={value.completion ?? ""} onChange={event => update("completion", event.target.value ? Number(event.target.value) as Completion : null)}>
            <option value="">未設定</option><option value={Completion.Done}>已完成</option><option value={Completion.NotDone}>未完成</option>
        </select></label>}
        <label className="field">人類實際投入（分鐘，選填）<input type="number" min={0} max={1440} step={1} value={value.effortMinutes ?? ""} onChange={event => update("effortMinutes", event.target.value === "" ? null : Number(event.target.value))}/></label>
        <SearchableMultiSelect label="關聯目標（可多選）" options={availableGoals.map(goal => GoalOptions.option(goal, labels))} selectedOptions={goals.map(goal => GoalOptions.option(goal, labels))} value={value.objectiveIds} disabled={busy} onChange={ids => update("objectiveIds", requiredObjectiveId === undefined ? ids : [...new Set([requiredObjectiveId, ...ids])])}/>
        <LabelPicker labels={labels} value={value.labelIds ?? []} disabled={busy} onChange={ids => update("labelIds", ids)}/>
        {metrics.length > 0 && <details><summary>量測數值（選填）</summary>{metrics.map(metric => <label className="field" key={metric.id}>{metric.name}（{metric.unit}）
            <input type="number" step="any" value={value.measurements.find(log => log.metricId === metric.id)?.value ?? ""} onChange={event => {
                const remaining = value.measurements.filter(log => log.metricId !== metric.id);
                update("measurements", event.target.value === "" ? remaining : [...remaining, { metricId: metric.id, value: Number(event.target.value) }]);
            }}/>
        </label>)}</details>}
        {combined && <CombinedTextNotice names={["執行結果／備註"]}/>}
        {error && <Notice error>{error}</Notice>}
        <div className="goal-actions"><button type="button" onClick={onCancel}>取消</button><button type="button" className="primary" onClick={save}>儲存執行記錄</button></div>
    </fieldset>;
}
