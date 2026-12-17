import { SearchableSelect } from "./SearchableMultiSelect.tsx";
import { GoalOptions } from "./GoalOptions.ts";
import { Modal } from "./Modal.tsx";
import { GoalLabelPicker } from "./GoalLabelPicker.tsx";
import { useState } from "react";
import { DeadlineKind, Scale, scaleLabels, type Dimension, type Goal, type Label } from "../shared/PlanningContracts.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { LocalClock } from "./LocalClock.ts";
import { TextField } from "./Fields.tsx";
import { AssignmentEditor } from "./CustomFieldEditor.tsx";
import type { FieldSet } from "../shared/CustomFieldContracts.ts";
import { GoalExecutionHistory } from "./GoalExecutionHistory.tsx";
import { GoalTrackingEditor } from "./GoalTrackingEditor.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { goalSchema } from "../shared/PlanningContracts.ts";

export function GoalEditor({ client, spaceId, goal, isNew, definitions, goals, dimensions, labels, onDimensionCreated, onSave, onCancel, onRemove }: {
    client: HTTPClient; spaceId: number;
    goal: Goal; isNew: boolean; definitions: FieldSet[]; goals: Goal[]; dimensions: Dimension[]; labels: Label[];
    onDimensionCreated: (value: Dimension) => void;
    onSave: (value: Goal) => void; onCancel: () => void; onRemove: () => string | void;
}) {
    const [value, setValue] = useState(goal);
    const [error, setError] = useState("");
    const [dimensionName, setDimensionName] = useState("");
    const [addingDimension, setAddingDimension] = useState(false);
    const [dimensionBusy, setDimensionBusy] = useState(false);

    function update<K extends keyof Goal>(key: K, next: Goal[K]) {
        setValue(previous => ({ ...previous, [key]: next }));
    }

    async function createDimension() {
        setDimensionBusy(true);
        setError("");

        try {
            const dimension = await client.saveDimension(spaceId, dimensionName.trim());
            onDimensionCreated(dimension);
            update("dimensionId", dimension.id);
            setDimensionName("");
            setAddingDimension(false);
        } catch (reason) {
            console.error("Dimension creation failed", reason);
            setError("面向未建立，請重試");
        } finally {
            setDimensionBusy(false);
        }
    }

    function changeScale(scale: Scale) {
        const date = value.period ?? new Date().toISOString().slice(0, 10);
        const period = scale === Scale.Timeless || scale === Scale.Unscheduled ? null : date;
        setValue(previous => ({ ...previous, scale, period }));
    }

    function save() {
        let period = value.period;
        if (period && value.scale === Scale.Year) {
            period = period.slice(0, 4) + "-01-01";
        } else if (period && value.scale === Scale.Month) {
            period = period.slice(0, 7) + "-01";
        } else if (period && value.scale === Scale.Week) {
            const day = new Date(period + "T00:00:00Z").getUTCDay();
            period = PlanningCalendar.addDays(period, -((day + 6) % 7));
        }

        if (!value.title.trim() || (value.scale >= Scale.Year && !period)) {
            setError("請輸入目標名稱及有效日期");
            return;
        }

        const result = goalSchema.safeParse({ ...value, title: value.title.trim(), period });
        if (!result.success) {
            setError("請確認執行頻率及達成條件設定");
            return;
        }

        onSave(result.data);
    }

    function cancel() {
        if (!dimensionBusy) {
            onCancel();
        }
    }

    function remove() {
        const message = onRemove();
        if (message) {
            setError(message);
        }
    }

    return <Modal title={isNew ? "新增目標" : "編輯目標"} onClose={cancel} wide>
        <fieldset disabled={dimensionBusy} className="planning-editor">
            <label className="field">目標名稱<input id="goal-title" autoFocus value={value.title} maxLength={120} onChange={event => update("title", event.target.value)}/></label>
            <TextField id="goal-description" label="補充說明（選填）" value={value.description} onChange={text => update("description", text)}/>
            <div className="planning-form-grid">
                <div><label className="field" htmlFor="goal-dimension">面向<select id="goal-dimension" value={value.dimensionId ?? ""} onChange={event => update("dimensionId", event.target.value ? Number(event.target.value) : null)}>
                    <option value="">未分類</option>{dimensions.filter(item => !item.archived || item.id === value.dimensionId).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select></label>
                    {addingDimension ? <div className="goal-actions"><input aria-label="新面向名稱" value={dimensionName} maxLength={120} onChange={event => setDimensionName(event.target.value)}/><button type="button" disabled={dimensionBusy || !dimensionName.trim()} onClick={createDimension}>建立面向</button><button type="button" disabled={dimensionBusy} onClick={() => setAddingDimension(false)}>取消新增</button></div> : <button type="button" className="plain" onClick={() => setAddingDimension(true)}>＋ 新增面向</button>}
                </div>
                <SearchableSelect label="上層目標" options={goals.filter(item => item.id !== goal.id).map(item => GoalOptions.option(item, labels, true))}
                    value={value.parentId ?? undefined} onChange={id => update("parentId", id ?? null)} placeholder="搜尋上層目標…"/>
                <label className="field">規劃尺度<select value={value.scale} onChange={event => changeScale(Number(event.target.value) as Scale)}>
                    {Object.entries(scaleLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select></label>
                {value.scale >= Scale.Year && <label className="field">配置日期<input type="date" value={value.period ?? ""} onChange={event => update("period", event.target.value || null)}/></label>}
                <label className="field">期限（選填）<input type="date" value={value.deadline ?? ""} onChange={event => setValue(previous => ({ ...previous, deadline: event.target.value || null, deadlineAt: null }))}/></label>
                {value.deadline && <><label className="field">期限時刻（選填）<input type="time" value={LocalClock.display(value.deadlineAt ?? null).slice(11)} onChange={event => update("deadlineAt", LocalClock.instant(event.target.value ? value.deadline + "T" + event.target.value : ""))}/></label><label className="field">期限類型<select value={value.deadlineKind ?? DeadlineKind.Adjustable} onChange={event => update("deadlineKind", Number(event.target.value) as DeadlineKind)}><option value={DeadlineKind.Adjustable}>可調整</option><option value={DeadlineKind.Fixed}>固定承諾</option></select></label></>}
            </div>
            <GoalLabelPicker labels={labels} value={value.labelIds} onChange={ids => update("labelIds", ids)}/>
            <GoalTrackingEditor client={client} spaceId={spaceId} goalId={value.id} goals={goals} labels={labels} targets={value.targets ?? []} schedule={value.schedule ?? null} onTargets={targets => update("targets", targets)} onSchedule={schedule => update("schedule", schedule)}/>
            {!isNew && <GoalExecutionHistory client={client} spaceId={spaceId} goal={goal}/>}
            <details><summary>自訂欄位集合</summary><AssignmentEditor definitions={definitions} value={value.customFields ?? []} onChange={fields => update("customFields", fields)}/></details>
            {error && <p role="alert" className="notice error">{error}</p>}
            <div className="planning-actions">{!isNew && <button onClick={remove}>移除目標</button>}<button onClick={cancel}>取消</button><button className="primary" disabled={dimensionBusy} onClick={save}>確認修改</button></div>
        </fieldset>
    </Modal>;
}
