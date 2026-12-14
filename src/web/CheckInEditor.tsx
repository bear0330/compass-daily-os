import { useState } from "react";
import { Forecast, forecastLabels, type Focus } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice, TextField } from "./Fields.tsx";
import { LocalClock } from "./LocalClock.ts";

export function CheckInEditor({ client, spaceId, focus, onSaved }: { client: HTTPClient; spaceId: number; focus: Focus; onSaved: () => void }) {
    const [outcome, setOutcome] = useState("");
    const [blocker, setBlocker] = useState("");
    const [nextAction, setNextAction] = useState("");
    const [forecast, setForecast] = useState(Forecast.Unknown);
    const [effort, setEffort] = useState("");
    const [checkpoint, setCheckpoint] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function save() {
        setBusy(true);
        setError("");
        try {
            await client.createCheckIn(spaceId, {
                focusId: focus.id, outcome, blocker, nextAction, forecast,
                effortMinutes: effort === "" ? null : Number(effort),
                checkpointAt: LocalClock.instant(checkpoint),
            });
            onSaved();
        } catch (reason) {
            console.error("Check-in failed", reason);
            setError("回報未儲存，請確認內容與時間");
        } finally {
            setBusy(false);
        }
    }

    return <fieldset className="planning-editor" disabled={busy}>
        <h3>進度檢查</h3>
        <TextField id="check-in-outcome" label="實際成果" value={outcome} onChange={setOutcome} rows={2}/>
        <TextField id="check-in-blocker" label="卡點及新發現（選填）" value={blocker} onChange={setBlocker} rows={2}/>
        <TextField id="check-in-next" label="下一步（選填）" value={nextAction} onChange={setNextAction} rows={2}/>
        <label className="field">交付可行性<select value={forecast} onChange={event => setForecast(Number(event.target.value) as Forecast)}>{Object.entries(forecastLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <div className="planning-form-grid">
            <label className="field">本段投入（分鐘）<input type="number" min={0} max={1440} value={effort} onChange={event => setEffort(event.target.value)}/></label>
            <label className="field">下一次檢查（台北時間）<input type="datetime-local" value={checkpoint} onChange={event => setCheckpoint(event.target.value)}/></label>
        </div>
        {error && <Notice error>{error}</Notice>}
        <div className="planning-actions"><button className="primary" disabled={!outcome.trim()} onClick={save}>儲存回報</button></div>
    </fieldset>;
}
