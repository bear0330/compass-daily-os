import { useEffect, useState } from "react";
import { HorizonRoadmap } from "../domain/HorizonRoadmap.ts";
import type { Horizon } from "../shared/HorizonContracts.ts";
import type { Dimension, Goal } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";
import { Modal } from "./Modal.tsx";

export function HorizonPanel({ client, spaceId, date, goals, dimensions, onEditingChange, onOpenGoal }: {
    client: HTTPClient; spaceId: number; date: string; goals: Goal[]; dimensions: Dimension[];
    onEditingChange: (editing: boolean) => void; onOpenGoal: (goal: Goal) => void;
}) {
    const [horizon, setHorizon] = useState<Horizon | null>();
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;
        client.readHorizon(spaceId).then(value => {
            if (active) {
                setHorizon(value);
            }
        }).catch(reason => {
            console.error("Horizon load failed", reason);
            if (active) {
                setError(true);
            }
        });

        return () => { active = false; };
    }, [client, spaceId]);

    useEffect(() => {
        onEditingChange(editing);
        return () => onEditingChange(false);
    }, [editing, onEditingChange]);

    if (error) {
        return <Notice error>七年終點讀取失敗，請重新整理。</Notice>;
    }
    if (horizon === undefined) {
        return <p className="muted">載入七年終點…</p>;
    }

    return <section className="horizon-panel" aria-label="七年終點">
        <div className="section-heading">
            {horizon ? <div><h3>終點日 {horizon.endDate}</h3><p className="muted">{describeRemaining(date, horizon.endDate)}</p></div>
                : <div><h3>尚未設定終點日</h3><p className="muted">選定一個固定日期，讓長期目標有明確的終點。</p></div>}
            <button type="button" onClick={() => setEditing(true)}>{horizon ? "編輯七年終點" : "設定七年終點"}</button>
        </div>
        {horizon && <>
            <div className="planning-form-grid">
                <HorizonVision title="7 年後的一年" text={horizon.yearVision}/>
                <HorizonVision title="7 年後的一週" text={horizon.weekVision}/>
            </div>
            <HorizonOverview roadmap={new HorizonRoadmap(goals, dimensions, date, horizon.endDate)} onOpenGoal={onOpenGoal}/>
        </>}
        {editing && <HorizonEditor client={client} spaceId={spaceId} date={date} horizon={horizon} onSaved={setHorizon} onClose={() => setEditing(false)}/>}
    </section>;
}

function describeRemaining(date: string, endDate: string) {
    const months = HorizonRoadmap.remainingMonths(date, endDate);
    if (months < 0) {
        return "已到達終點，可以回顧成果並訂定下一個終點。";
    }

    return "距離終點還有 " + Math.floor(months / 12) + " 年 " + months % 12 + " 個月";
}

function HorizonVision({ title, text }: { title: string; text: string }) {
    return <div><h4>{title}</h4><p className={text ? "horizon-vision" : "muted"}>{text || "尚未描述"}</p></div>;
}

function HorizonOverview({ roadmap, onOpenGoal }: { roadmap: HorizonRoadmap; onOpenGoal: (goal: Goal) => void }) {
    const cell = (goals: Goal[]) => goals.map(goal => <button type="button" className="horizon-goal" key={goal.id} onClick={() => onOpenGoal(goal)}>{goal.title}</button>);

    return <div className="horizon-overview" tabIndex={0} role="region" aria-label="通往終點的總覽">
        <table>
            <thead><tr><th scope="col">面向</th>{roadmap.years.map(year => <th scope="col" key={year}>{year}</th>)}<th scope="col">七年終點</th></tr></thead>
            <tbody>{roadmap.rows.map(({ dimension, years, destination }) => <tr key={dimension?.id ?? "unclassified"}>
                <th scope="row">{dimension?.name ?? "未分類"}</th>
                {years.map((goals, index) => <td key={roadmap.years[index]}>{cell(goals)}</td>)}
                <td>{destination.length ? cell(destination) : <span className="muted">尚無目標</span>}</td>
            </tr>)}</tbody>
        </table>
    </div>;
}

function HorizonEditor({ client, spaceId, date, horizon, onSaved, onClose }: {
    client: HTTPClient; spaceId: number; date: string; horizon: Horizon | null; onSaved: (value: Horizon) => void; onClose: () => void;
}) {
    const [endDate, setEndDate] = useState(horizon?.endDate ?? HorizonRoadmap.suggestEnd(date));
    const [yearVision, setYearVision] = useState(horizon?.yearVision ?? "");
    const [weekVision, setWeekVision] = useState(horizon?.weekVision ?? "");

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save() {
        if (horizon && horizon.endDate !== endDate && !window.confirm("終點日固定不動，目標才不會一直往後延。確定要變更嗎？")) {
            return;
        }

        setBusy(true);
        setError("");

        try {
            onSaved(await client.saveHorizon(spaceId, { endDate, yearVision, weekVision }));
            onClose();
        } catch (reason) {
            console.error("Horizon save failed", reason);
            setError("七年終點未儲存，請確認日期在十年內並重試。");
            setBusy(false);
        }
    }

    return <Modal title="七年終點" onClose={() => { if (!busy) { onClose(); } }} wide>
        <fieldset disabled={busy}>
            <label className="field">終點日<input type="date" value={endDate} onChange={event => setEndDate(event.target.value)}/></label>
            <TextField id="horizon-year" label="7 年後的一年（選填）" rows={5} value={yearVision} onChange={setYearVision}/>
            <TextField id="horizon-week" label="7 年後的一週（選填）" rows={5} value={weekVision} onChange={setWeekVision}/>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions">
                <button type="button" onClick={onClose}>取消</button>
                <button type="button" className="primary" disabled={!endDate} onClick={save}>{busy ? "儲存中…" : "儲存"}</button>
            </div>
        </fieldset>
    </Modal>;
}
