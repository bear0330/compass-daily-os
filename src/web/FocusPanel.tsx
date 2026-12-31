import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { CheckpointStatus, type Checkpoint } from "../shared/FocusContracts.ts";
import { useEffect, useState } from "react";
import { forecastLabels, type Focus, type CheckIn, type GoalSnapshot, type FocusInput } from "../shared/PlanningContracts.ts";
import type { Bottleneck } from "../shared/BottleneckContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import { Notice, TextField } from "./Fields.tsx";
import { CheckInEditor } from "./CheckInEditor.tsx";

import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { LocalClock } from "./LocalClock.ts";

const checkpointStatusLabels = {
    [CheckpointStatus.Pending]: "待檢查",
    [CheckpointStatus.Answered]: "已回報",
    [CheckpointStatus.Cancelled]: "已取消／調整",
};

export function FocusPanel({ client, spaceId, date, bottleneck, onExecutionChanged, executionRevision }: { client: HTTPClient; spaceId: number; date: string; bottleneck?: Bottleneck; onExecutionChanged: () => void; executionRevision: number }) {
    const [goals, setGoals] = useState<GoalSnapshot[]>([]);
    const [focus, setFocus] = useState<Focus | null>(null);
    const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
    const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
    const [goalId, setGoalId] = useState<number>();
    const [outcome, setOutcome] = useState("");
    const [minimumOutcome, setMinimumOutcome] = useState("");
    const [estimate, setEstimate] = useState("");
    const [previous, setPrevious] = useState<Focus | null>(null);
    const [effort, setEffort] = useState<number | null>(null);
    const [budget, setBudget] = useState("");
    const [checkpoint, setCheckpoint] = useState("");
    const [nextAction, setNextAction] = useState("");
    const [reason, setReason] = useState("");
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState(false);
    const [checking, setChecking] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState(false);

    function applyFocus(value: Focus | null) {
        setFocus(value);
        setGoalId(value?.objectiveId);
        setOutcome(value?.outcome ?? "");
        setMinimumOutcome(value?.minimumOutcome ?? "");
        setEstimate(value?.workEstimateMinutes == null ? "" : String(value.workEstimateMinutes / 60));
        setBudget(value?.budgetMinutes === null || value?.budgetMinutes === undefined ? "" : String(value.budgetMinutes / 60));
        setCheckpoint(LocalClock.display(value?.checkpointAt ?? null));
        setNextAction(value?.nextAction ?? "");
        setReason("");
        setEditing(false);
    }

    useEffect(() => {
        let active = true;
        setLoading(true);
        setChecking(false);
        setMessage("");

        Promise.all([client.readPlanning(spaceId, false), client.readFocus(spaceId, date), client.readFocus(spaceId, PlanningCalendar.addDays(date, -1))]).then(([plan, current, yesterday]) => {
            if (active) {
                setGoals(plan.goals);
                applyFocus(current.focus);
                setCheckIns(current.checkIns);
                setCheckpoints(current.checkpoints);
                setEffort(current.effortMinutes);
                setPrevious(yesterday.focus && plan.goals.some(goal => goal.id === yesterday.focus?.objectiveId) ? yesterday.focus : null);
                setLoading(false);
            }
        }).catch(reason => {
            console.error("Focus load failed", reason);
            if (active) {
                setError(true);
                setMessage("無法讀取每日執行安排");
                setLoading(false);
            }
        });
        return () => { active = false; };
    }, [client, spaceId, date]);

    useEffect(() => {
        let active = true;
        client.readFocus(spaceId, date).then(current => {
            if (active) {
                setEffort(current.effortMinutes);
                setCheckpoints(current.checkpoints);
            }
        }).catch(reason => console.error("Focus effort read failed", reason));

        return () => { active = false; };
    }, [client, spaceId, date, executionRevision]);

    async function continuePrevious() {
        if (!previous) {
            return;
        }
        setBusy(true);
        try {
            applyFocus(await client.saveFocus(spaceId, date, {
                objectiveId: previous.objectiveId, outcome: previous.outcome, minimumOutcome: previous.minimumOutcome,
                workEstimateMinutes: previous.workEstimateMinutes, budgetMinutes: null, checkpointAt: null, nextAction: previous.nextAction, reason: "",
            }));
            onExecutionChanged();
        } catch (reason) {
            console.error("Continue previous focus failed", reason);
            setError(true);
            setMessage("未能延續昨日目標");
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        if (goalId === undefined) {
            return;
        }

        setBusy(true);
        setMessage("");
        try {
            const input: FocusInput = {
                objectiveId: goalId, outcome, minimumOutcome, workEstimateMinutes: estimate === "" ? null : Math.round(Number(estimate) * 60), budgetMinutes: budget === "" ? null : Math.round(Number(budget) * 60),
                checkpointAt: LocalClock.instant(checkpoint), nextAction, reason,
            };
            applyFocus(await client.saveFocus(spaceId, date, input));
            setEffort((await client.readFocus(spaceId, date)).effortMinutes);
            setError(false);
            setMessage("今日核心目標已確認");
            onExecutionChanged();
        } catch (reason) {
            console.error("Focus save failed", reason);
            setError(true);
            setMessage("儲存失敗，請確認目標、成果與時間設定");
        } finally {
            setBusy(false);
        }
    }

    async function markBottleneck(onBottleneck: boolean) {
        if (!focus) {
            return;
        }

        setBusy(true);
        try {
            setFocus(await client.markBottleneck(spaceId, date, { focusId: focus.id, onBottleneck: focus.onBottleneck === onBottleneck ? null : onBottleneck }));
            setError(false);
            setMessage("");
        } catch (reason) {
            console.error("Bottleneck mark failed", reason);
            setError(true);
            setMessage("標記未儲存，請重試");
        } finally {
            setBusy(false);
        }
    }

    async function refresh() {
        onExecutionChanged();
        try {
            const current = await client.readFocus(spaceId, date);
            applyFocus(current.focus);
            setCheckIns(current.checkIns);
            setCheckpoints(current.checkpoints);
            setEffort(current.effortMinutes);
            setChecking(false);
            setError(false);
            setMessage("進度已回報");
        } catch (reason) {
            console.error("Focus refresh failed", reason);
            setError(true);
            setMessage("回報已送出，重新讀取失敗。請重新整理頁面。");
        }
    }

    async function refreshCheckpoint() {
        try {
            const current = await client.readFocus(spaceId, date);
            applyFocus(current.focus);
            setCheckIns(current.checkIns);
            setCheckpoints(current.checkpoints);
            setEffort(current.effortMinutes);
        } catch (reason) {
            console.error("Checkpoint refresh failed", reason);
            setError(true);
            setMessage("無法更新檢查點，請重試");
        }
    }

    const objective = goals.find(goal => goal.id === focus?.objectiveId);
    const parent = goals.find(goal => goal.id === objective?.parentId);

    return <section className={focus ? "section focus-panel" : "section focus-tools"}>
        {focus && <div className="section-heading"><h2>★ 今日核心目標</h2><span className="muted">由九宮格選定</span></div>}
        {message && <Notice error={error}>{message}</Notice>}
        {loading && <p className="muted">載入每日安排…</p>}
        {!loading && !focus && previous && <button type="button" className="plain" disabled={busy} onClick={continuePrevious}>延續昨日核心目標</button>}
        {!loading && focus && !editing && <>
            <p className="focus-summary">{objective?.title ?? "原規劃目標"} </p>
            {parent && <p className="muted">上層目標：{parent.title}</p>}
            <p>{focus.outcome}</p>
            {bottleneck && <div className="focus-bottleneck">
                <p><span className="muted">目前的瓶頸</span>{bottleneck.content}</p>
                <div className="bottleneck-choices" role="group" aria-label="今天的核心有處理瓶頸嗎？">
                    <span>今天的核心有在處理它嗎？</span>
                    <button type="button" disabled={busy} aria-pressed={focus.onBottleneck === true} onClick={() => markBottleneck(true)}>有</button>
                    <button type="button" disabled={busy} aria-pressed={focus.onBottleneck === false} onClick={() => markBottleneck(false)}>沒有</button>
                </div>
            </div>}
            {focus.minimumOutcome && <p>最低可接受成果：{focus.minimumOutcome}</p>}
            {focus.workEstimateMinutes != null && <p>預估工作量：{focus.workEstimateMinutes / 60} 小時</p>}
            <div className="focus-stats">
                <div><span className="muted">時間預算</span><strong>{focus.budgetMinutes === null ? "未設定" : focus.budgetMinutes / 60 + " 小時"}</strong></div>
                <div><span className="muted">已記錄投入</span><strong>{effort === null ? "未記錄" : effort + " 分鐘"}</strong></div>
                <div><span className="muted">下一次檢查</span><strong id="focus-next-checkpoint">{LocalClock.display(focus.checkpointAt).replace("T", " ") || "未安排"}</strong></div>
            </div>
            {focus.nextAction && <p>下一步：{focus.nextAction}</p>}
            <div className="planning-actions"><ActionIconButton icon={ActionIcon.Refresh} label="重新讀取檢查點" disabled={checking || busy} onClick={refreshCheckpoint}/><ActionIconButton icon={ActionIcon.Edit} label="調整今日安排" disabled={checking} onClick={() => setEditing(true)}/><button className="primary" onClick={() => setChecking(value => !value)}>回報進度</button></div>
            {checking && <Modal title="回報進度" onClose={() => setChecking(false)}><CheckInEditor key={focus.id} client={client} spaceId={spaceId} focus={focus} onSaved={refresh}/></Modal>}
        </>}
        {!loading && editing && focus && <Modal title="調整核心目標安排" onClose={() => { if (!busy) { applyFocus(focus); } }}><fieldset disabled={busy}>
            <TextField id="focus-outcome" label="今日預期成果" value={outcome} onChange={setOutcome} rows={2}/>
            <TextField id="focus-minimum" label="最低可接受成果（選填）" value={minimumOutcome} onChange={setMinimumOutcome} rows={2}/>
            <div className="planning-form-grid">
                <label className="field">預估工作量（小時，選填）<input type="number" min="0" step="0.25" value={estimate} onChange={event => setEstimate(event.target.value)}/></label>
                <label className="field">時間預算（小時）<input type="number" min="0" max="24" step="0.25" value={budget} onChange={event => setBudget(event.target.value)}/></label>
                <label className="field">下一次檢查（台北時間）<input type="datetime-local" value={checkpoint} onChange={event => setCheckpoint(event.target.value)}/></label>
            </div>
            <TextField id="focus-next-action" label="下一個動作（選填）" value={nextAction} onChange={setNextAction} rows={2}/>
            {focus && <TextField id="focus-reason" label="調整原因（選填）" value={reason} onChange={setReason} rows={2}/>}
            <div className="planning-actions">{focus && <button onClick={() => applyFocus(focus)}>取消</button>}<button className="primary" disabled={!goalId || !outcome.trim()} onClick={save}>確認今日安排</button></div>
        </fieldset></Modal>}
        {!loading && checkpoints.length > 0 && <details className="planning-editor"><summary>檢查點紀錄（{checkpoints.length}）</summary>{[...checkpoints].sort((left, right) => right.id - left.id).map(item => <article className="goal-card" key={item.id}>
            <p>{LocalClock.display(item.dueAt).replace("T", " ")} · {checkpointStatusLabels[item.status]}</p>
            <p className="muted">{item.assistantTokenName ?? "使用者"} · {LocalClock.display(item.createdAt).replace("T", " ")}</p>
            {item.reason && <p>{item.reason}</p>}
        </article>)}</details>}
        {!loading && checkIns.length > 0 && <details className="planning-editor"><summary>今日回報紀錄（{checkIns.length}）</summary>{checkIns.map(item => <article className="goal-card" key={item.id}><p className="muted">{LocalClock.display(item.createdAt).replace("T", " ")} · {forecastLabels[item.forecast]}</p><p>{item.outcome}</p>{item.blocker && <p>卡點：{item.blocker}</p>}{item.nextAction && <p>下一步：{item.nextAction}</p>}</article>)}</details>}
    </section>;
}
