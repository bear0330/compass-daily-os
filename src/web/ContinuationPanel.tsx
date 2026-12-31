import { useEffect, useState } from "react";
import type { Compass } from "../shared/Contracts.ts";
import type { ContinuationCandidate } from "../shared/ActionContracts.ts";
import { workStatusLabels } from "../shared/FocusContracts.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import { Notice } from "./Fields.tsx";

function keyOf(item: ContinuationCandidate) {
    return item.kind + ":" + item.sourceId;
}

export function ContinuationPanel({ client, spaceId, date, compasses, revision, onSaved }: {
    client: HTTPClient; spaceId: number; date: string; compasses: Compass[]; revision: number; onSaved: () => void;
}) {
    const yesterday = PlanningCalendar.addDays(date, -1);
    const [sourceDate, setSourceDate] = useState(yesterday);
    const [items, setItems] = useState<ContinuationCandidate[]>([]);
    const [selected, setSelected] = useState<string[]>([]);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const labels = new Map(compasses.flatMap(compass => [...compass.items, ...compass.inactiveItems].map(item => [item.id, item.label] as const)));

    useEffect(() => {
        let active = true;
        setLoading(true);
        setSelected([]);
        client.listContinuations(spaceId, date, sourceDate).then(value => {
            if (active) {
                setItems(value);
                setError("");
            }
        }).catch(reason => {
            console.error("Continuation read failed", reason);
            if (active) {
                setError("無法讀取未完成行動");
            }
        }).finally(() => { if (active) { setLoading(false); } });
        return () => { active = false; };
    }, [client, spaceId, date, sourceDate, revision]);

    async function save() {
        setBusy(true);
        setError("");
        try {
            await client.continueActions(spaceId, { date, sourceDate, choices: items.filter(item => selected.includes(keyOf(item))).map(({ kind, sourceId }) => ({ kind, sourceId })) });
            setOpen(false);
            setSourceDate(yesterday);
            onSaved();
        } catch (reason) {
            console.error("Continuation save failed", reason);
            setError("延續未完成，請重試。");
        } finally {
            setBusy(false);
        }
    }

    return <>
        <button type="button" className="plain continuation-trigger" onClick={() => { setSourceDate(yesterday); setOpen(true); }}>↪ 延續未完成{!loading && sourceDate === yesterday && items.length > 0 ? "（" + items.length + "）" : ""}</button>
        {open && <Modal title="延續未完成行動" busy={busy} onClose={() => {
            setOpen(false);
            setSourceDate(yesterday);
        }}>
            <fieldset disabled={busy}>
                <label className="field">來源日期<input type="date" max={yesterday} value={sourceDate} onChange={event => { if (event.target.value && event.target.value <= yesterday) { setSourceDate(event.target.value); } }}/></label>
                <p className="muted">選擇要繼續的項目，會帶入原九宮格及目標關聯。昨天的工時與量測保留在昨天。</p>
                {loading ? <p role="status">讀取中…</p> : <>
                    {items.length > 0 && <button type="button" className="plain" onClick={() => setSelected(selected.length === items.length ? [] : items.map(keyOf))}>{selected.length === items.length ? "取消全選" : "全選"}</button>}
                    <div className="continuation-list">{items.map(item => <label className="continuation-row" key={keyOf(item)}>
                        <input type="checkbox" checked={selected.includes(keyOf(item))} onChange={event => setSelected(previous => event.target.checked ? [...previous, keyOf(item)] : previous.filter(key => key !== keyOf(item)))}/>
                        <span><strong>{item.title}</strong><small>{item.itemIds.map(id => labels.get(id)).filter(Boolean).join(" · ") || "其他今日安排"}{item.work ? " · " + workStatusLabels[item.work.status] : ""}</small>{item.work?.nextAction && <small>下一步：{item.work.nextAction}</small>}</span>
                    </label>)}</div>
                    {!items.length && <p className="muted">這一天沒有可延續的未完成項目。</p>}
                </>}
                {error && <Notice error>{error}</Notice>}
                <div className="planning-actions"><button type="button" onClick={() => setOpen(false)}>取消</button><button type="button" className="primary" disabled={loading || !selected.length} onClick={save}>延續 {selected.length} 項</button></div>
            </fieldset>
        </Modal>}
    </>;
}
