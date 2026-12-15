import { useEffect, useState } from "react";
import { WorkStatus, workStatusLabels, type WorkState } from "../shared/FocusContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";
import { LocalClock } from "./LocalClock.ts";

export function WorkStatePanel({ client, spaceId, goals }: { client: HTTPClient; spaceId: number; goals: GoalSnapshot[] }) {
    const [states, setStates] = useState<WorkState[]>([]);
    const [objectiveId, setObjectiveId] = useState<number>();
    const [status, setStatus] = useState(WorkStatus.Ready);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        client.listWorkStates(spaceId).then(value => {
            if (active) {
                setStates(value);
            }
        }).catch(reason => {
            console.error("Work states failed", reason);
            if (active) {
                setError("工作狀態讀取失敗");
            }
        });

        return () => { active = false; };
    }, [client, spaceId]);

    function select(id: number | undefined) {
        const current = states.find(item => item.objectiveId === id);
        setObjectiveId(id);
        setStatus(current?.status ?? WorkStatus.Ready);
        setNote(current?.note ?? "");
    }

    async function save() {
        if (objectiveId === undefined) {
            return;
        }

        setBusy(true);
        setError("");
        try {
            const current = await client.saveWorkState(spaceId, objectiveId, { status, note });
            setStates(previous => [current, ...previous.filter(item => item.objectiveId !== objectiveId)]);
            select(undefined);
        } catch (reason) {
            console.error("Work state save failed", reason);
            setError("工作狀態未儲存");
        } finally {
            setBusy(false);
        }
    }

    return <section className="planning-editor">
        <h3>平行工作狀態</h3>
        <p className="muted">此處保存實際工作狀態，今日核心目標與正式規劃維持獨立。</p>
        {states.filter(state => state.status !== WorkStatus.Completed).map(state => <article className="goal-card" key={state.id}>
            <strong>{goals.find(goal => goal.id === state.objectiveId)?.title ?? "目標 #" + state.objectiveId}</strong>
            <p>{workStatusLabels[state.status]} · {LocalClock.display(state.createdAt)}</p>
            {state.note && <p>{state.note}</p>}
            {goals.some(goal => goal.id === state.objectiveId) && <button type="button" disabled={busy} onClick={() => select(state.objectiveId)}>更新狀態</button>}
        </article>)}
        {states.some(state => state.status === WorkStatus.Completed) && <details><summary>已完成工作</summary>{states.filter(state => state.status === WorkStatus.Completed).map(state => <p key={state.id}>{goals.find(goal => goal.id === state.objectiveId)?.title ?? "目標 #" + state.objectiveId} · {LocalClock.display(state.createdAt)}</p>)}</details>}
        <fieldset disabled={busy}>
            <label className="field">目標<select value={objectiveId ?? ""} onChange={event => select(Number(event.target.value) || undefined)}><option value="">選擇目標</option>{goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
            {objectiveId !== undefined && <>
                <label className="field">工作狀態<select value={status} onChange={event => setStatus(Number(event.target.value) as WorkStatus)}>{Object.entries(workStatusLabels).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
                <TextField id="work-state-note" label="等待對象、目前進度或待審查內容（選填）" value={note} onChange={setNote} rows={2}/>
                <button className="primary" type="button" onClick={save}>儲存狀態</button>
            </>}
        </fieldset>
        {error && <Notice error>{error}</Notice>}
    </section>;
}
