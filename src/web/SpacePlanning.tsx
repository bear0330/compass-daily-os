import { useEffect, useState } from "react";
import type { Space, Dimension } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { PlanningBoard } from "./PlanningBoard.tsx";
import { Notice } from "./Fields.tsx";

export function SpacePlanning({ client, space, date, onCreated }: { client: HTTPClient; space: Space; date: string; onCreated: (space: Space) => void }) {
    const [error, setError] = useState("");
    const [creating, setCreating] = useState(false);
    const [busy, setBusy] = useState(false);
    const [name, setName] = useState("");
    const [dimensions, setDimensions] = useState<Dimension[]>([]);
    const [source, setSource] = useState<number>();

    useEffect(() => {
        if (!creating) {
            return;
        }

        client.readPlanning(space.id).then(value => setDimensions(value.dimensions.filter(item => !item.archived))).catch(reason => {
            console.error("Source dimensions failed", reason);
            setError("無法讀取來源面向");
        });
    }, [client, space.id, creating]);

    async function create() {
        setBusy(true);
        setError("");
        try {
            const created = await client.createSpace(name, source ?? null);
            setName("");
            setCreating(false);
            onCreated(created);
        } catch (reason) {
            console.error("Space creation failed", reason);
            setError("新增空間失敗");
        } finally {
            setBusy(false);
        }
    }

    return <>
        <section className="section planning-toolbar">
            <strong>{space.name}空間</strong>
            <button onClick={() => setCreating(value => !value)}>＋ 新增空間</button>
            {creating && <fieldset disabled={busy} className="goal-actions">
                <input aria-label="空間名稱" value={name} onChange={event => setName(event.target.value)} placeholder="新空間名稱"/>
                <select aria-label="展開來源" value={source ?? ""} onChange={event => setSource(event.target.value ? Number(event.target.value) : undefined)}>
                    <option value="">獨立空間</option>
                    {dimensions.map(item => <option key={item.id} value={item.id}>展開：{item.name}</option>)}
                </select>
                <button disabled={!name.trim()} onClick={create}>建立</button>
            </fieldset>}
            {error && <Notice error>{error}</Notice>}
        </section>
        <PlanningBoard client={client} space={space} date={date}/>
    </>;
}
