import { useEffect, useState } from "react";
import { WorkStatus, workStatusLabels, type ResumePoint, type WorkState } from "../shared/FocusContracts.ts";
import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import type { ActionWorkInput } from "../shared/ActionContracts.ts";
import { HTTPClient, HTTPError } from "./HTTPClient.ts";
import { ExecutionNoteField, Notice, TextField } from "./Fields.tsx";
import type { Label } from "../shared/PlanningContracts.ts";
import { LabelPicker } from "./LabelPicker.tsx";
import { Modal } from "./Modal.tsx";

export function ActionWorkDialog({ client, spaceId, date, title, record, objectiveId, itemId, labels, onSaved, onClose, onDetails }: {
    client: HTTPClient; spaceId: number; date: string; title: string; record?: ExecutionRecord;
    objectiveId?: number; itemId?: number; labels: Label[]; onSaved: (record: ExecutionRecord) => void; onClose: () => void; onDetails: () => void;
}) {
    const [value, setValue] = useState<ActionWorkInput>({
        status: record?.completion === Completion.Done ? WorkStatus.Completed : record?.work?.status ?? WorkStatus.Ready,
        note: record?.work?.note ?? "", nextAction: record?.work?.nextAction ?? "", reference: record?.work?.reference ?? "",
    });

    const originalContent = record?.content ?? "";
    const [content, setContent] = useState(originalContent);

    const originalLabelIds = record?.labelIds ?? [];
    const [labelIds, setLabelIds] = useState(originalLabelIds);
    const unsaved = content !== originalContent || labelIds.length !== originalLabelIds.length || labelIds.some(id => !originalLabelIds.includes(id));

    const [priorPoint, setPriorPoint] = useState<ResumePoint>();
    const [priorState, setPriorState] = useState<WorkState>();
    const [recordId, setRecordId] = useState(record?.id);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const linkedObjective = record?.dailyObjectiveId ?? record?.directObjectiveId ?? objectiveId;
    useEffect(() => {
        if (linkedObjective == null) {
            return;
        }
        let active = true;
        Promise.all([client.listWorkStates(spaceId, linkedObjective), client.listResumePoints(spaceId)]).then(([states, points]) => {
            if (active) {
                setPriorState(states[0]);
                setPriorPoint(points.find(point => point.objectiveId === linkedObjective && !point.resumedAt));
            }
        }).catch(reason => console.error("Related goal recovery read failed", reason));

        return () => { active = false; };
    }, [client, spaceId, linkedObjective]);

    function usePrior() {
        setValue(previous => ({ ...previous, status: priorState?.status === WorkStatus.Completed ? WorkStatus.Ready : priorState?.status ?? WorkStatus.Paused,
            note: [priorState?.note, priorPoint?.content, priorPoint?.blocker].filter(Boolean).join("\n"),
            nextAction: priorPoint?.nextAction ?? previous.nextAction, reference: priorPoint?.reference ?? previous.reference }));
    }

    async function save() {
        setBusy(true);
        setError("");
        try {
            const id = recordId ?? (await client.saveExecution(spaceId, {
                date, title, content: "", checklist: true, completion: null, objectiveIds: objectiveId === undefined ? [] : [objectiveId],
                compassItemIds: itemId === undefined ? [] : [itemId], measurements: [],
            })).id;
            setRecordId(id);

            const contentChange = content === originalContent ? undefined : { expected: originalContent, value: content };
            const saved = await client.saveActionWork(spaceId, id, { ...value, contentChange, labelIds });

            onSaved(saved);
            onClose();
        } catch (reason) {
            console.error("Action state save failed", reason);
            setError(reason instanceof HTTPError && reason.status === 409 ? "備註已有更新，請先保留輸入並重新整理。" : "行動未儲存，請重試。");
        } finally {
            setBusy(false);
        }
    }

    return <Modal title={title || "工作狀態"} onClose={() => { if (!busy) { onClose(); } }}>
        <fieldset disabled={busy}>
            {(priorPoint || priorState) && <details className="planning-editor"><summary>此目標的既有工作背景</summary>{priorState && <p>{workStatusLabels[priorState.status]} · {priorState.note}</p>}{priorPoint && <><p>{priorPoint.content}</p><p>下一步：{priorPoint.nextAction}</p>{priorPoint.reference && <p>{priorPoint.reference}</p>}</>}<button type="button" onClick={usePrior}>帶入工作背景</button></details>}
            <ExecutionNoteField value={content} onChange={setContent}/>
            <LabelPicker labels={labels} value={labelIds} onChange={setLabelIds}/>
            <label className="field">工作狀態<select value={value.status} onChange={event => setValue(previous => ({ ...previous, status: Number(event.target.value) as WorkStatus }))}>
                {Object.entries(workStatusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <TextField id="action-work-note" label="目前做到哪裡／等待什麼（選填）" rows={2} compact value={value.note} onChange={note => setValue(previous => ({ ...previous, note }))}/>
            <TextField id="action-work-next" label="下次第一個動作（選填）" rows={2} compact value={value.nextAction} onChange={nextAction => setValue(previous => ({ ...previous, nextAction }))}/>
            <TextField id="action-work-reference" label="背景參照或連結（選填）" rows={2} compact value={value.reference} onChange={reference => setValue(previous => ({ ...previous, reference }))}/>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions">
                <button type="button" className="plain" onClick={() => {
                    if (!unsaved || window.confirm("備註或標籤尚未儲存，確定切換？")) {
                        onDetails();
                    }
                }}>執行結果與數值 ↗</button>
                <button type="button" onClick={onClose}>取消</button>
                <button type="button" className="primary" onClick={save}>{busy ? "儲存中…" : "儲存"}</button>
            </div>
        </fieldset>
    </Modal>;
}

export function ActionWorkSummary({ record }: { record?: ExecutionRecord }) {
    if (!record?.work && !record?.continuedFrom) {
        return null;
    }

    return <div className="action-work-summary">
        {record.continuedFrom && <small>延續自 {record.continuedFrom}</small>}
        {record.work && record.completion !== Completion.Done && <>
            <small>{workStatusLabels[record.work.status]}</small>
            {record.work.note && <p>{record.work.note}</p>}
            {record.work.nextAction && <p>下一步：{record.work.nextAction}</p>}
        </>}
    </div>;
}
