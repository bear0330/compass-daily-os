import { useState } from "react";
import type { Compass } from "../shared/Contracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function CompassEditor({ compass, client, spaceId, onSaved }: { compass: Compass; client: HTTPClient; spaceId: number; onSaved: (value: Compass) => void }) {
    const [draft, setDraft] = useState(compass);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);

    function moveItem(id: number, position: number) {
        setDraft(current => {
            const item = current.items.find(value => value.id === id)!;
            return {
                ...current,
                items: current.items.map(value => {
                    if (value.id === id) {
                        return { ...value, position };
                    }
                    if (value.position === position) {
                        return { ...value, position: item.position };
                    }
                    return value;
                }),
            };
        });
    }

    async function save() {
        setBusy(true);
        setNotice("");

        try {
            const saved = await client.updateCompass(spaceId, draft.id, draft);
            setDraft(saved);
            onSaved(saved);
            setError(false);
            setNotice("設定已儲存");
        } catch (error) {
            console.error("Compass update failed");
            setError(true);
            setNotice("設定未儲存，請確認每格均有名稱。");
        } finally {
            setBusy(false);
        }
    }

    return <section className="section">
        <label className="field">羅盤名稱<input value={draft.name} maxLength={100} onChange={event => setDraft({ ...draft, name: event.target.value })}/></label>
        <div className="compass-grid">
            {[...draft.items].sort((left, right) => left.position - right.position).map(item =>
                <div className="compass-cell" key={item.id} data-center={item.position === 5}>
                    <label className="field">第 {item.position} 格
                        <input id={"label-" + item.id} value={item.label} maxLength={100} onChange={event => setDraft(current => ({ ...current, items: current.items.map(value => value.id === item.id ? { ...value, label: event.target.value } : value) }))}/>
                    </label>
                    <label className="field">移至
                        <select value={item.position} onChange={event => moveItem(item.id, Number(event.target.value))}>
                            {Array.from({ length: 9 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
                        </select>
                    </label>
                </div>)}
        </div>
        {notice && <Notice error={error}>{notice}</Notice>}
        <button className="primary" onClick={save} disabled={busy}>儲存羅盤設定</button>
    </section>;
}
