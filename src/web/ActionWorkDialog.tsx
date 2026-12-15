import { useState } from "react";
import { WorkStatus, workStatusLabels } from "../shared/FocusContracts.ts";
import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import type { ActionWorkInput } from "../shared/ActionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";
import { Modal } from "./Modal.tsx";

export function ActionWorkDialog({ client, spaceId, date, title, record, objectiveId, itemId, onSaved, onClose, onDetails }: {
    client: HTTPClient; spaceId: number; date: string; title: string; record?: ExecutionRecord;
    objectiveId?: number; itemId?: number; onSaved: () => void; onClose: () => void; onDetails: () => void;
}) {
    const [value, setValue] = useState<ActionWorkInput>({
        status: record?.completion === Completion.Done ? WorkStatus.Completed : record?.work?.status ?? WorkStatus.Ready,
        note: record?.work?.note ?? "", nextAction: record?.work?.nextAction ?? "", reference: record?.work?.reference ?? "",
    });
    const [recordId, setRecordId] = useState(record?.id);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save() {
        setBusy(true);
        setError("");
        try {
            const id = recordId ?? (await client.saveExecution(spaceId, {
                date, title, content: "", checklist: true, completion: null, objectiveIds: objectiveId === undefined ? [] : [objectiveId],
                compassItemIds: itemId === undefined ? [] : [itemId], measurements: [],
            })).id;
            setRecordId(id);
            await client.saveActionWork(spaceId, id, value);
            onSaved();
            onClose();
        } catch (reason) {
            console.error("Action state save failed", reason);
            setError("工作狀態未儲存，請重試。");
        } finally {
            setBusy(false);
        }
    }

    return <Modal title={title || "工作狀態"} onClose={() => { if (!busy) { onClose(); } }}>
        <fieldset disabled={busy}>
            <label className="field">工作狀態<select value={value.status} onChange={event => setValue(previous => ({ ...previous, status: Number(event.target.value) as WorkStatus }))}>
                {Object.entries(workStatusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <TextField id="action-work-note" label="目前做到哪裡／等待什麼（選填）" rows={2} value={value.note} onChange={note => setValue(previous => ({ ...previous, note }))}/>
            <TextField id="action-work-next" label="下次第一個動作（選填）" rows={2} value={value.nextAction} onChange={nextAction => setValue(previous => ({ ...previous, nextAction }))}/>
            <TextField id="action-work-reference" label="背景參照或連結（選填）" rows={2} value={value.reference} onChange={reference => setValue(previous => ({ ...previous, reference }))}/>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions">
                <button type="button" className="plain" onClick={onDetails}>執行結果與數值 ↗</button>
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
