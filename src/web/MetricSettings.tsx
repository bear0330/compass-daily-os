import { useEffect, useState } from "react";
import type { Metric } from "../shared/ExecutionContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function MetricSettings({ client, spaceId }: { client: HTTPClient; spaceId: number }) {
    const [metrics, setMetrics] = useState<Metric[]>([]);
    const [name, setName] = useState("");
    const [unit, setUnit] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let active = true;
        client.listMetrics(spaceId).then(value => {
            if (active) {
                setMetrics(value);
            }
        }).catch(reason => {
            console.error("Metric load failed", reason);
            if (active) {
                setError("無法讀取指標");
            }
        });

        return () => { active = false; };
    }, [client, spaceId]);

    async function create() {
        setBusy(true);
        setError("");
        try {
            const metric = await client.createMetric(spaceId, name, unit);
            setMetrics(previous => [...previous, metric]);
            setName("");
            setUnit("");
        } catch (reason) {
            console.error("Metric create failed", reason);
            setError("指標未建立");
        } finally {
            setBusy(false);
        }
    }

    return <section className="section settings-form">
        <p className="muted">指標可由同一空間中的不同目標共用。</p>
        <ul className="settings-list">{metrics.map(metric => <li key={metric.id}><strong>{metric.name}</strong><span className="muted">{metric.unit}</span></li>)}</ul>
        <fieldset disabled={busy} className="settings-fields">
            <label className="field">指標名稱<input value={name} onChange={event => setName(event.target.value)} placeholder="例如睡眠時數"/></label>
            <label className="field">單位<input value={unit} onChange={event => setUnit(event.target.value)} placeholder="例如小時"/></label>
            <button className="primary" type="button" disabled={!name.trim() || !unit.trim()} onClick={create}>新增指標</button>
        </fieldset>
        {error && <Notice error>{error}</Notice>}
    </section>;
}
