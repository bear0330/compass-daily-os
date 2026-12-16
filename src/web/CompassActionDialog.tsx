import { GoalLabelPicker } from "./GoalLabelPicker.tsx";
import { useState } from "react";
import type { Dimension, GoalSnapshot, Label } from "../shared/PlanningContracts.ts";
import type { CompassGoal, ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import { Notice } from "./Fields.tsx";

type Mode = "action" | "goal" | "reference" | "record";

export function CompassActionDialog({ client, spaceId, date, itemId, itemLabel, itemDimensionId, goals, dimensions, labels, links, records, onSaved, onClose }: {
    client: HTTPClient; spaceId: number; date: string; itemId: number; itemLabel: string; itemDimensionId: number;
    goals: GoalSnapshot[]; dimensions: Dimension[]; labels: Label[]; links: CompassGoal[]; records: ExecutionRecord[];
    onSaved: () => void; onClose: () => void;
}) {
    const [mode, setMode] = useState<Mode>("action");
    const [title, setTitle] = useState("");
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
            if (mode === "action") {
                await client.saveExecution(spaceId, {
                    date, title: title.trim(), content: "", checklist: true, completion: null,
                    objectiveIds: goalId === undefined ? [] : [goalId], measurements: [], compassItemIds: [itemId],
                });
            } else if (mode === "goal") {
                const id = createdGoalId ?? (await client.createDailyGoal(spaceId, {
                    date, title: title.trim(), parentId: goalId ?? null, dimensionId: dimensionId ?? null, labelIds,
                })).id;
                setCreatedGoalId(id);
                await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: id });
            } else if (mode === "reference" && goalId !== undefined) {
                await client.linkCompassGoal(spaceId, { date, itemId, objectiveId: goalId });
            } else if (mode === "record" && recordId !== undefined) {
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

    const valid = mode === "action" || mode === "goal" ? Boolean(title.trim()) : mode === "reference" ? goalId !== undefined : recordId !== undefined;
    const choices = mode === "reference" ? goals.filter(goal => !links.some(link => link.objectiveId === goal.id)) : goals;
    const modeOptions: { value: Mode; label: string }[] = [
        { value: "action", label: "待辦行動" },
        { value: "goal", label: "新增日目標" },
        { value: "reference", label: "已有目標" },
        { value: "record", label: "已有記錄" },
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
            {(mode === "action" || mode === "goal") && <label className="field">{mode === "action" ? "想做什麼？" : "目標名稱"}<input autoFocus maxLength={120} value={title} disabled={createdGoalId !== undefined} placeholder="例如：看一下黃金走勢" onChange={event => setTitle(event.target.value)}/></label>}
            {mode !== "record" && <label className="field">{mode === "reference" ? "選擇目標" : mode === "goal" ? "上層目標（選填）" : "關聯目標（選填）"}
                <select value={goalId ?? ""} disabled={createdGoalId !== undefined} onChange={event => setGoalId(event.target.value ? Number(event.target.value) : undefined)}>
                    <option value="">{mode === "reference" ? "選擇正式目標" : "無"}</option>
                    {choices.map(goal => <option key={goal.id} value={goal.id}>{goal.title}{goal.period ? " · " + goal.period : ""}</option>)}
                </select>
            </label>}
            {mode === "goal" && <><label className="field">面向（選填）<select value={dimensionId ?? ""} disabled={createdGoalId !== undefined} onChange={event => setDimensionId(event.target.value ? Number(event.target.value) : undefined)}>
                <option value="">未分類</option>{dimensions.filter(item => !item.archived).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label><GoalLabelPicker labels={labels} value={labelIds} onChange={setLabelIds} disabled={createdGoalId !== undefined}/><p className="muted">建立 {date} 的正式日目標，既有草稿將保留。</p></>}
            {mode === "record" && <label className="field">選擇今日記錄<select value={recordId ?? ""} onChange={event => setRecordId(event.target.value ? Number(event.target.value) : undefined)}><option value="">選擇已有記錄</option>{records.filter(record => !record.compassItemIds.includes(itemId)).map(record => <option key={record.id} value={record.id}>{record.title || record.content.slice(0, 60) || "記錄 #" + record.id}</option>)}</select></label>}
            {mode === "action" && <p className="muted">儲存後直接在九宮格打勾。備註、數值與時間可稍後補充。</p>}
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!valid} onClick={save}>{busy ? "儲存中…" : "新增"}</button></div>
        </fieldset>
    </Modal>;
}
