import { useEffect, useState } from "react";
import type { ResumePoint } from "../shared/FocusContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";
import { LocalClock } from "./LocalClock.ts";

export function ResumePanel({ client, spaceId, goals, focusId }: { client: HTTPClient; spaceId: number; goals: GoalSnapshot[]; focusId?: number }) {
    const [points, setPoints] = useState<ResumePoint[]>([]);
    const [creating, setCreating] = useState(false);
    const [goalId, setGoalId] = useState<number>();
    const [content, setContent] = useState("");
    const [blocker, setBlocker] = useState("");
    const [nextAction, setNextAction] = useState("");
    const [reference, setReference] = useState("");
    const [reason, setReason] = useState("");
    const [resumeAt, setResumeAt] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        client.listResumePoints(spaceId).then(value => {
            if (active) {
                setPoints(value);
            }
        }).catch(reason => {
            console.error("Resume points load failed", reason);
            if (active) {
                setError("無法讀取恢復點");
            }
        });
        return () => { active = false; };
    }, [client, spaceId]);

    async function save() {
        if (!goalId) {
            return;
        }
        setBusy(true);
        setError("");
        try {
            const point = await client.createResumePoint(spaceId, { objectiveId: goalId, content, blocker, nextAction, reference, reason, resumeAt: LocalClock.instant(resumeAt) });
            setPoints(previous => [point, ...previous]);
            setCreating(false);
            setContent("");
            setBlocker("");
            setNextAction("");
            setReference("");
            setReason("");
            setResumeAt("");
        } catch (reason) {
            console.error("Resume point save failed", reason);
            setError("恢復點未儲存");
        } finally {
            setBusy(false);
        }
    }

    async function resume(id: number) {
        setBusy(true);
        setError("");
        try {
            await client.resume(spaceId, id);
            setPoints(await client.listResumePoints(spaceId));
        } catch (reason) {
            console.error("Resumption failed", reason);
            setError("未能恢復工作");
        } finally {
            setBusy(false);
        }
    }

    return <div className="planning-editor">
        <h3>工作恢復點</h3>
        {points.filter(point => !point.resumedAt).map(point => <article className="goal-card" key={point.id}>
            <strong>{goals.find(goal => goal.id === point.objectiveId)?.title ?? "歷史目標 #" + point.objectiveId}</strong>
            <p>{point.content}</p>{point.blocker && <p>卡點：{point.blocker}</p>}<p>下一步：{point.nextAction}</p>
            {point.reference && <p>參照：{point.reference}</p>}{point.reason && <p>原因：{point.reason}</p>}
            {point.resumeAt && <p>預計恢復：{LocalClock.display(point.resumeAt)}</p>}
            <button disabled={busy} onClick={() => resume(point.id)}>標記已恢復</button>
        </article>)}
        {creating ? <fieldset disabled={busy}>
            <label className="field">暫停的目標<select value={goalId ?? ""} onChange={event => setGoalId(Number(event.target.value) || undefined)}><option value="">請選擇</option>{goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
            <TextField id="resume-content" label="目前做到哪裡" value={content} onChange={setContent} rows={2}/>
            <TextField id="resume-blocker" label="卡點（選填）" value={blocker} onChange={setBlocker} rows={2}/>
            <TextField id="resume-next" label="下次第一個動作" value={nextAction} onChange={setNextAction} rows={2}/>
            <TextField id="resume-reference" label="背景參照（選填）" value={reference} onChange={setReference} rows={2}/>
            <TextField id="resume-reason" label="暫停原因（選填）" value={reason} onChange={setReason} rows={2}/>
            <label className="field">預計恢復時刻（選填）<input type="datetime-local" value={resumeAt} onChange={event => setResumeAt(event.target.value)}/></label>
            <div className="planning-actions"><button onClick={() => setCreating(false)}>取消</button><button className="primary" disabled={!goalId || !content.trim() || !nextAction.trim()} onClick={save}>儲存恢復點</button></div>
        </fieldset> : <button disabled={!goals.length} onClick={() => { setGoalId(focusId); setCreating(true); }}>＋ 暫停工作</button>}
        {points.some(point => point.resumedAt) && <details><summary>已恢復的工作</summary>{points.filter(point => point.resumedAt).map(point => <p key={point.id}>{point.content} · {LocalClock.display(point.resumedAt)}</p>)}</details>}
        {error && <Notice error>{error}</Notice>}
    </div>;
}
