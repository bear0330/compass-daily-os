import { CompassLayout } from "../domain/CompassLayout.ts";
import { useState } from "react";
import type { Compass, CompassInput } from "../shared/Contracts.ts";
import type { Dimension } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function CompassEditor({ compass, dimensions, client, spaceId, onSaved }: { compass: Compass; dimensions: Dimension[]; client: HTTPClient; spaceId: number; onSaved: (value: Compass) => void }) {
    const [draft, setDraft] = useState<CompassInput>({ name: compass.name, items: compass.items.map(({ dimensionId, position }) => ({ dimensionId, position })) });
    const [notice, setNotice] = useState("");
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);

    function selectDimension(position: number, dimensionId: number) {
        setDraft(current => {
            const previous = current.items.find(item => item.position === position)!;
            return {
                ...current,
                items: current.items.map(item => {
                    if (item.position === position) {
                        return { ...item, dimensionId };
                    }
                    if (item.dimensionId === dimensionId) {
                        return { ...item, dimensionId: previous.dimensionId };
                    }
                    return item;
                }),
            };
        });
    }

    async function save() {
        setBusy(true);
        setNotice("");

        try {
            const saved = await client.updateCompass(spaceId, compass.id, draft);
            setDraft({ name: saved.name, items: saved.items.map(({ dimensionId, position }) => ({ dimensionId, position })) });
            onSaved(saved);
            setError(false);
            setNotice("設定已儲存");
        } catch (reason) {
            console.error("Compass update failed", reason);
            setError(true);
            setNotice("設定未儲存，請選擇九個有效面向。");
        } finally {
            setBusy(false);
        }
    }

    return <section className="section">
        <p className="muted">從空間的所有面向選出九個主要面向。選擇已在九宮格中的面向會交換位置；其他面向及其歷史紀錄仍保留。</p>
        <label className="field">羅盤名稱<input value={draft.name} maxLength={100} onChange={event => setDraft({ ...draft, name: event.target.value })}/></label>
        <div className="compass-grid">
            {[...draft.items].sort((left, right) => left.position - right.position).map(item =>
                <div className="compass-cell" key={item.position} data-center={CompassLayout.isCenter(item)}>
                    <label className="field" htmlFor={"compass-position-" + item.position}>第 {item.position} 格
                        <select id={"compass-position-" + item.position} value={item.dimensionId} onChange={event => selectDimension(item.position, Number(event.target.value))}>
                            {dimensions.filter(dimension => !dimension.archived).map(dimension => <option key={dimension.id} value={dimension.id}>{dimension.name}</option>)}
                        </select>
                    </label>
                </div>)}
        </div>
        {notice && <Notice error={error}>{notice}</Notice>}
        <button className="primary" onClick={save} disabled={busy}>儲存羅盤設定</button>
    </section>;
}
