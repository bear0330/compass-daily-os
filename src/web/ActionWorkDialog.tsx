import { useEffect, useState } from "react";
import { WorkStatus, workStatusLabels, type ResumePoint, type WorkState } from "../shared/FocusContracts.ts";
import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import type { ActionDetailsInput } from "../shared/ActionContracts.ts";
import { ActionDetails } from "../domain/ActionDetails.ts";
import { HTTPClient } from "./HTTPClient.ts";
import type { Draft } from "./DraftSaver.ts";
import { RecordSaver } from "./RecordSaver.ts";
import { CombinedTextNotice, ExecutionNoteField, Notice, TextField } from "./Fields.tsx";
import type { Label } from "../shared/PlanningContracts.ts";
import { LabelPicker } from "./LabelPicker.tsx";
import { Modal } from "./Modal.tsx";

const textLabels = { content: "備註", note: "目前做到哪裡／等待什麼", nextAction: "下次第一個動作", reference: "背景參照或連結" };

export function ActionWorkDialog({ client, spaceId, date, title, record, objectiveId, itemId, labels, onSaved, onClose, onDetails }: {
    client: HTTPClient; spaceId: number; date: string; title: string; record?: ExecutionRecord;
    objectiveId?: number; itemId?: number; labels: Label[]; onSaved: (record: ExecutionRecord) => void; onClose: () => void; onDetails: () => void;
}) {
    const [draft, setDraft] = useState<Draft<ActionDetailsInput>>(() => ({ base: ActionDetails.of(record), value: ActionDetails.of(record) }));
    const [combined, setCombined] = useState<(keyof typeof textLabels)[]>([]);
    const { value } = draft;
    const unsaved = !ActionDetails.equal(draft.base, value);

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

    function update(changes: Partial<ActionDetailsInput>) {
        setDraft(previous => ({ ...previous, value: { ...previous.value, ...changes } }));
    }

    function usePrior() {
        update({ status: priorState?.status === WorkStatus.Completed ? WorkStatus.Ready : priorState?.status ?? WorkStatus.Paused,
            note: [priorState?.note, priorPoint?.content, priorPoint?.blocker].filter(Boolean).join("\n"),
            nextAction: priorPoint?.nextAction ?? value.nextAction, reference: priorPoint?.reference ?? value.reference });
    }

    async function save() {
        setBusy(true);
        setError("");
        try {
            const id = recordId ?? (await client.createExecution(spaceId, {
                date, title, content: "", checklist: true, completion: null, objectiveIds: objectiveId === undefined ? [] : [objectiveId],
                compassItemIds: itemId === undefined ? [] : [itemId], measurements: [],
            })).id;
            setRecordId(id);

            const result = await new RecordSaver(client, spaceId, date, id).saveDetails(draft);
            if ("draft" in result) {
                setDraft(result.draft);
                setCombined(result.combined);
                return;
            }

            onSaved(result.saved);
            onClose();
        } catch (reason) {
            console.error("Action state save failed", reason);
            setDraft(previous => ({ ...previous, attempted: draft.value }));
            setError("行動未儲存，輸入仍保留，請重試。");
        } finally {
            setBusy(false);
        }
    }

    return <Modal title={title || "工作狀態"} onClose={() => { if (!busy) { onClose(); } }}>
        <fieldset disabled={busy}>
            {(priorPoint || priorState) && <details className="planning-editor"><summary>此目標的既有工作背景</summary>{priorState && <p>{workStatusLabels[priorState.status]} · {priorState.note}</p>}{priorPoint && <><p>{priorPoint.content}</p><p>下一步：{priorPoint.nextAction}</p>{priorPoint.reference && <p>{priorPoint.reference}</p>}</>}<button type="button" onClick={usePrior}>帶入工作背景</button></details>}
            <ExecutionNoteField value={value.content} onChange={content => update({ content })}/>
            <LabelPicker labels={labels} value={value.labelIds} onChange={labelIds => update({ labelIds })}/>
            <label className="field">工作狀態<select value={value.status} onChange={event => update({ status: Number(event.target.value) as WorkStatus })}>
                {Object.entries(workStatusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <TextField id="action-work-note" label={textLabels.note + "（選填）"} rows={2} compact value={value.note} onChange={note => update({ note })}/>
            <TextField id="action-work-next" label={textLabels.nextAction + "（選填）"} rows={2} compact value={value.nextAction} onChange={nextAction => update({ nextAction })}/>
            <TextField id="action-work-reference" label={textLabels.reference + "（選填）"} rows={2} compact value={value.reference} onChange={reference => update({ reference })}/>
            {combined.length > 0 && <CombinedTextNotice names={combined.map(field => textLabels[field])}/>}
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions">
                <button type="button" className="plain" onClick={() => {
                    if (!unsaved || window.confirm("目前的修改尚未儲存，確定切換？")) {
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
