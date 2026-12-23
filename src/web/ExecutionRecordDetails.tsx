import { useState } from "react";
import { Completion, type ExecutionRecord, type Metric } from "../shared/ExecutionContracts.ts";
import { workStatusLabels } from "../shared/FocusContracts.ts";
import type { Label } from "../shared/PlanningContracts.ts";
import { LabelBadges } from "./LabelBadges.tsx";
import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { Modal } from "./Modal.tsx";

export function ExecutionRecordDetails({ record, title, metrics, labels }: { record?: ExecutionRecord; title: string; metrics: Metric[]; labels: Label[] }) {
    const [open, setOpen] = useState(false);

    if (!record) {
        return null;
    }

    const status = record.completion === Completion.Done ? "已完成" : record.work ? workStatusLabels[record.work.status] : record.completion === Completion.NotDone ? "未完成" : "";
    const hasDetails = Boolean(record.content.trim() || record.work || record.continuedFrom || record.effortMinutes !== null || record.measurements.length);

    return <>
        <div className="record-indicators">
            <LabelBadges labels={labels} value={record.labelIds}/>
            {status && <span className="record-status" data-completed={record.completion === Completion.Done}>{status}</span>}
            {record.continuedFrom && <span className="record-status">延續</span>}
            {hasDetails && <ActionIconButton icon={ActionIcon.Record} label={"查看執行記錄：" + title} className="record-detail-trigger" onClick={() => setOpen(true)}/>}
        </div>
        {open && <Modal title={title + " · 執行記錄"} onClose={() => setOpen(false)}>
            <div className="record-detail-content">
                {status && <p className="record-status" data-completed={record.completion === Completion.Done}>{status}</p>}
                {record.effortMinutes !== null && <p><strong>實際投入：</strong>{record.effortMinutes} 分鐘</p>}
                {record.continuedFrom && <p><strong>延續自：</strong>{record.continuedFrom}</p>}
                {record.content && <section><h3>執行結果／備註</h3><p>{record.content}</p></section>}
                {record.work?.note && <section><h3>工作進度</h3><p>{record.work.note}</p></section>}
                {record.work?.nextAction && <section><h3>下一步</h3><p>{record.work.nextAction}</p></section>}
                {record.work?.reference && <section><h3>背景參照</h3><p>{record.work.reference}</p></section>}
                {record.measurements.length > 0 && <section><h3>量測數值</h3>{record.measurements.map(log => {
                    const metric = metrics.find(item => item.id === log.metricId);
                    return <p key={log.metricId}>{metric?.name ?? "指標 #" + log.metricId}：{log.value} {metric?.unit}</p>;
                })}</section>}
            </div>
        </Modal>}
    </>;
}
