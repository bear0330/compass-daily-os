import { SearchableSelect } from "./SearchableMultiSelect.tsx";
import { LabelPicker } from "./LabelPicker.tsx";
import { useState } from "react";
import type { Dimension, GoalSnapshot, Label } from "../shared/PlanningContracts.ts";
import type { CompassGoal, ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import { ExecutionNoteField, Notice } from "./Fields.tsx";
import { GoalOptions } from "./GoalOptions.ts";

enum Mode { Action, Goal, Reference, Record }

export function CompassActionDialog({ client, spaceId, date, itemId, itemLabel, itemDimensionId, goals, dimensions, labels, links, records, onSaved, onClose }: {
    client: HTTPClient; spaceId: number; date: string; itemId: number; itemLabel: string; itemDimensionId: number;
    goals: GoalSnapshot[]; dimensions: Dimension[]; labels: Label[]; links: CompassGoal[]; records: ExecutionRecord[];
    onSaved: () => void; onClose: () => void;
}) {
    const [mode, setMode] = useState<Mode>(Mode.Action);
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [goalId, setGoalId] = useState<number>();
    const [recordId, setRecordId] = useState<number>();
    const [dimensionId, setDimensionId] = useState<number | undefined>(itemDimensionId);
    const [labelIds, setLabelIds] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [createdGoalId, setCreatedGoalId] = useState<number>();

    async function save() {
        setBusy(true);
        setError("");

        try {
            if (mode === Mode.Action) {
                await client.createExecution(spaceId, {
                    date, title: title.trim(), content, checklist: true, completion: null,
                    objectiveIds: goalId === undefined ? [] : [goalId], labelIds, measurements: [], compassItemIds: [itemId],
                });
            } else if (mode === Mode.Goal) {
                const id = createdGoalId ?? (await client.createDailyGoal(spaceId, {
                    date, title: title.trim(), parentId: goalId ?? null, dimensionId: dimensionId ?? null, labelIds,
                })).id;
                setCreatedGoalId(id);
                await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: id });
            } else if (mode === Mode.Reference && goalId !== undefined) {
                await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: goalId });
            } else if (mode === Mode.Record && recordId !== undefined) {
                await client.linkCompassExecution(spaceId, itemId, recordId);
            }

            onSaved();
            onClose();
        } catch (reason) {
            console.error("Compass item save failed", reason);
            setError("未能儲存，請確認資料後重試。");
        } finally {
            setBusy(false);
        }
    }

    const valid = mode === Mode.Action || mode === Mode.Goal ? Boolean(title.trim()) : mode === Mode.Reference ? goalId !== undefined : recordId !== undefined;
    const choices = mode === Mode.Reference ? goals.filter(goal => !links.some(link => link.objectiveId === goal.id)) : goals;
    const modeOptions: { value: Mode; label: string }[] = [
        { value: Mode.Action, label: "待辦行動" },
        { value: Mode.Goal, label: "新增日目標" },
        { value: Mode.Reference, label: "已有目標" },
        { value: Mode.Record, label: "已有記錄" },
    ];

    return <Modal title={itemLabel + " · 新增"} onClose={() => {
        if (!busy) {
            onClose();
        }
    }}>
        <fieldset disabled={busy}>
            <div className="modal-tabs">{modeOptions.map(option => <button type="button" key={option.value} aria-pressed={mode === option.value} disabled={createdGoalId !== undefined} onClick={() => {
                setMode(option.value);
                setGoalId(undefined);
                setError("");
            }}>{option.label}</button>)}</div>
            {(mode === Mode.Action || mode === Mode.Goal) && <label className="field">{mode === Mode.Action ? "想做什麼？" : "目標名稱"}<input autoFocus maxLength={120} value={title} disabled={createdGoalId !== undefined} placeholder="例如：看一下黃金走勢" onChange={event => setTitle(event.target.value)}/></label>}
            {mode !== Mode.Record && <SearchableSelect label={mode === Mode.Reference ? "選擇目標" : mode === Mode.Goal ? "上層目標（選填）" : "關聯目標（選填）"}
                options={choices.map(goal => GoalOptions.option(goal, labels, true))}
                value={goalId} onChange={setGoalId} disabled={busy || createdGoalId !== undefined} placeholder="搜尋正式目標…"/>}
            {mode === Mode.Goal && <label className="field">面向（選填）<select value={dimensionId ?? ""} disabled={createdGoalId !== undefined} onChange={event => setDimensionId(event.target.value ? Number(event.target.value) : undefined)}>
                <option value="">未分類</option>{dimensions.filter(item => !item.archived).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>}
            {(mode === Mode.Action || mode === Mode.Goal) && <LabelPicker labels={labels} value={labelIds} onChange={setLabelIds} disabled={createdGoalId !== undefined}/>}
            {mode === Mode.Record && <SearchableSelect label="選擇今日記錄"
                options={records.filter(record => !record.compassItemIds.includes(itemId)).map(record => ({ value: record.id, label: record.title || record.content.slice(0, 60) || "記錄 #" + record.id }))}
                value={recordId} onChange={setRecordId} disabled={busy} placeholder="搜尋今日記錄…"/>}
            {mode === Mode.Action && <ExecutionNoteField value={content} onChange={setContent}/>}
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!valid} onClick={save}>{busy ? "儲存中…" : "新增"}</button></div>
        </fieldset>
    </Modal>;
}
