import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { WorkStatus, workStatusLabels } from "../shared/FocusContracts.ts";
import { useEffect, useState } from "react";
import { DailyComparisonStatus, type DailyComparison, type DailyComparisonEvidence } from "../shared/DailyComparisonContracts.ts";
import { forecastLabels } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";
import { Notice, TextField } from "./Fields.tsx";

const labels = {
    [DailyComparisonStatus.Upcoming]: "尚未到時間",
    [DailyComparisonStatus.AwaitingReport]: "等待回報",
    [DailyComparisonStatus.NoReportAfterEnd]: "預定時段已過・尚無回報",
    [DailyComparisonStatus.Reported]: "已有執行回報",
    [DailyComparisonStatus.Completed]: "已有完成回報",
    [DailyComparisonStatus.NotCompleted]: "已回報未完成",
    [DailyComparisonStatus.Unlinked]: "自由行程・待補充",
};

class ComparisonFormat {
    static duration(minutes: number | null) {
        if (minutes === null) {
            return "未記錄";
        }
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        return hours ? hours + " 小時" + (remainder ? " " + remainder + " 分" : "") : remainder + " 分鐘";
    }

    static gap(minutes: number | null) {
        if (minutes === null) {
            return "—";
        }
        return (minutes > 0 ? "+" : minutes < 0 ? "−" : "") + this.duration(Math.abs(minutes));
    }
}

function EvidenceList({ items }: { items: DailyComparisonEvidence[] }) {
    return <ul className="comparison-evidence">{items.map(item => <li key={item.id}>
        <strong>{item.title || "進度回報"}</strong>
        {item.effortMinutes !== null && <small>{ComparisonFormat.duration(item.effortMinutes)}</small>}
        {item.content && <p>{item.content}</p>}
        {item.forecast !== null && <p className="muted">{forecastLabels[item.forecast]}</p>}
        {item.blocker && <p className="muted">卡點：{item.blocker}</p>}
        {item.nextAction && <p className="muted">下一步：{item.nextAction}</p>}
    </li>)}</ul>;
}

export function DailyComparisonPanel({ client, spaceId, date, revision, notes, onNotes, records }: {
    client: HTTPClient; spaceId: number; date: string; revision: number; notes: string; onNotes: (value: string) => void; records: ExecutionRecord[];
}) {
    const [comparison, setComparison] = useState<DailyComparison>();
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let active = true;
        client.readDailyComparison(spaceId, date).then(value => {
            if (active) {
                setComparison(value);
                setError("");
            }
        }).catch(reason => {
            console.error("Daily comparison read failed", reason);
            if (active) {
                setError("無法更新執行對照");
            }
        });

        return () => { active = false; };
    }, [client, spaceId, date, revision, reload]);

    const pending = records.filter(record => record.checklist && record.completion !== Completion.Done && record.work && [WorkStatus.InProgress, WorkStatus.Waiting, WorkStatus.Review, WorkStatus.Paused].includes(record.work.status));

    return <section className="daily-comparison">
        <div className="section-heading"><h3>D · 事實與執行落差</h3><button type="button" className="plain" onClick={() => setReload(previous => previous + 1)}>重新整理</button></div>
        <p className="muted">自動對照 P 的時間安排、九宮格完成狀態及執行回報。時間差僅比較已記錄的人類投入與預留時間。</p>
        {error && <Notice error>{error}</Notice>}
        {!comparison && !error && <p className="muted" role="status">讀取中…</p>}
        {comparison && <>
            {!comparison.groups.length && <p className="muted">P 尚無時間安排，可直接記錄執行事實。</p>}
            {comparison.groups.map(group => <article className="comparison-row" key={group.blocks[0].id}>
                <div className="comparison-plan">
                    <strong>{group.blocks[0].title}</strong>
                    {group.blocks.map(block => <small key={block.id}>{TimeBlockLayout.format(block.startMinute)}–{TimeBlockLayout.format(block.startMinute + block.durationMinutes)}{block.title === group.blocks[0].title ? "" : " · " + block.title}</small>)}
                    <span className="muted">{labels[group.status]}</span>
                </div>
                <div className="comparison-times">
                    <span><small>預留</small>{ComparisonFormat.duration(group.plannedMinutes)}</span>
                    <span><small>已記錄投入</small>{ComparisonFormat.duration(group.actualMinutes)}</span>
                    <span><small>差額</small>{ComparisonFormat.gap(group.gapMinutes)}</span>
                    {group.actualMinutes !== null && group.unmeasuredCount > 0 && <p className="muted">另有 {group.unmeasuredCount} 筆未填時間</p>}
                </div>
                {group.evidence.length > 0 && <details><summary>執行事實（{group.evidence.length}）</summary><EvidenceList items={group.evidence}/></details>}
            </article>)}
            {comparison.unplanned.length > 0 && <details className="comparison-extra" open><summary>未對應 P 的實際工作（{comparison.unplanned.length}）</summary><EvidenceList items={comparison.unplanned}/></details>}
            {comparison.ambiguous.length > 0 && <details className="comparison-extra"><summary>同時關聯多個安排的記錄（{comparison.ambiguous.length}）</summary><p className="muted">保留事實，暫不分配投入時間，避免重複計算。</p><EvidenceList items={comparison.ambiguous}/></details>}
        </>}
        {pending.length > 0 && <details className="comparison-extra" open><summary>尚未收尾的工作（{pending.length}）</summary><ul className="comparison-evidence">{pending.map(record => <li key={record.id}><strong>{record.title}</strong><small>{workStatusLabels[record.work!.status]}</small>{record.work?.note && <p>{record.work.note}</p>}{record.work?.nextAction && <p>下一步：{record.work.nextAction}</p>}</li>)}</ul></details>}
        <TextField id="pdca-do" label="自由補充：事實、落差、臨時插單或原因" rows={4} value={notes} onChange={onNotes}/>
    </section>;
}
