import { useEffect, useState } from "react";
import { ReviewPeriod, reviewPeriodLabels, type ReviewSummary } from "../shared/ReviewContracts.ts";
import { AchievementStatus } from "../shared/ExecutionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";

class PrivateExport {
    static serialize(value: unknown): unknown {
        if (Array.isArray(value)) {
            return value.map(item => this.serialize(item));
        }
        if (value !== null && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).map(([key, item]) => [key.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase()), this.serialize(item)]));
        }
        return value;
    }

    static download(value: unknown, filename: string) {
        const URLValue = URL.createObjectURL(new Blob([JSON.stringify(this.serialize(value), null, 2)], { type: "application/json" }));
        const anchor = document.createElement("a");
        anchor.href = URLValue;
        anchor.download = filename;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(URLValue), 1000);
    }
}

export function ReviewPanel({ client, spaceId, initialDate, onDirtyChange }: { client: HTTPClient; spaceId: number | null; initialDate: string; onDirtyChange: (dirty: boolean) => void }) {
    const [date, setDate] = useState(initialDate);
    const [period, setPeriod] = useState(ReviewPeriod.Week);
    const [summary, setSummary] = useState<ReviewSummary>();
    const [reflection, setReflection] = useState("");
    const [improvement, setImprovement] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);

    useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

    useEffect(() => {
        let active = true;
        setSummary(undefined);
        client.readReview(spaceId, period, date).then(value => {
            if (active) {
                setSummary(value);
                setReflection(value.note?.reflection ?? "");
                setImprovement(value.note?.improvement ?? "");
                setDirty(false);
            }
        }).catch(reason => {
            console.error("Review read failed", reason);
            if (active) {
                setError(true);
                setMessage("週期回顧讀取失敗");
            }
        });

        return () => { active = false; };
    }, [client, spaceId, period, date]);

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setMessage("");
        try {
            await action();
            setError(false);
        } catch (reason) {
            console.error("Review operation failed", reason);
            setError(true);
            setMessage("操作未完成");
        } finally {
            setBusy(false);
        }
    }

    function canChange() {
        return !dirty || window.confirm("回顧尚未儲存，確定切換期間？");
    }

    const labels = { [AchievementStatus.Missing]: "尚無資料", [AchievementStatus.Pending]: "進行中", [AchievementStatus.Achieved]: "已達成", [AchievementStatus.NotAchieved]: "未達成" };

    return <section className="section">
        <h2>{spaceId === null ? "個人整體回顧" : "空間週期回顧"}</h2>
        <div className="planning-toolbar">
            <label>週期 <select value={period} disabled={busy} onChange={event => { if (canChange()) { setPeriod(Number(event.target.value) as ReviewPeriod); } }}>{Object.entries(reviewPeriodLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label>日期 <input type="date" value={date} disabled={busy} onChange={event => { if (event.target.value && canChange()) { setDate(event.target.value); } }}/></label>
        </div>
        {message && <Notice error={error}>{message}</Notice>}
        {summary && <>
            <p>{summary.from} 至 {summary.to}</p>
            <div className="focus-stats"><div>有記錄的日期<strong>{summary.recordedDays}</strong></div><div>完成事件 / 全部事件<strong>{summary.completedEvents} / {summary.recordedEvents}</strong></div><div>已記錄投入<strong>{summary.effortMinutes === null ? "未記錄" : summary.effortMinutes + " 分鐘"}</strong></div></div>
            <h3>目標與達成情況</h3>
            <p className="muted">依目前正式規劃，顯示各達成條件原本的評估週期。</p>
            {summary.goals.map(({ goal, achievements, spaceName }) => <details className="goal-card" key={goal.id}><summary>{spaceName && spaceName + " · "}{goal.title}</summary>{achievements.length ? achievements.map((item, index) => <p key={index}>{item.from} 至 {item.to}：{item.actual ?? "—"} / {item.target.threshold} {item.unit} · {labels[item.status]}</p>) : <p className="muted">自由回顧或無適用評估期間</p>}</details>)}
            <details className="planning-editor"><summary>實際執行記錄（{summary.records.length}）</summary>{summary.records.map(record => <p key={record.id}>{record.date} · {record.spaceName && record.spaceName + " · "}{record.title} {record.content}</p>)}</details>
            <TextField id="review-reflection" label="回顧" value={reflection} onChange={value => { setReflection(value); setDirty(true); }}/>
            <TextField id="review-improvement" label="改善方向" value={improvement} onChange={value => { setImprovement(value); setDirty(true); }}/>
            <div className="planning-actions">
                <button disabled={busy} onClick={() => run(async () => { PrivateExport.download(await client.exportSpace(spaceId, period, date), "compass-" + spaceId + "-" + summary.from + ".json"); setMessage("已產生私人 JSON 匯出"); })}>{spaceId === null ? "匯出個人及各空間資料" : "匯出此空間與期間"}</button>
                <button className="primary" disabled={busy || !dirty} onClick={() => run(async () => { await client.saveReview(spaceId, { period, date, reflection, improvement }); setDirty(false); setMessage("回顧已儲存"); })}>儲存回顧</button>
            </div>
        </>}
    </section>;
}
