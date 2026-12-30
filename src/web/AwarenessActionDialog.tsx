import { useState } from "react";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import type { AwarenessNote } from "../shared/AwarenessContracts.ts";
import type { Compass } from "../shared/Contracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import { Notice } from "./Fields.tsx";
import { Modal } from "./Modal.tsx";
import type { Awareness } from "./useAwareness.ts";

/** Where an action can be placed, and who to tell once it is. */
export type ActionPlacement = { spaces: Space[]; compasses: Map<number, Compass[]>; onArranged: () => void };

class CompassCells {
    private static readonly center = 5;

    static list({ compasses }: ActionPlacement, spaceId: number) {
        const available = compasses.get(spaceId) ?? [];

        return available.flatMap(compass => [...compass.items].sort((left, right) => left.position - right.position)
            .map(({ id, label, position }) => ({ id, position, label: available.length > 1 ? compass.name + " · " + label : label })));
    }

    static suggest(placement: ActionPlacement, spaceId: number) {
        return this.list(placement, spaceId).find(cell => cell.position === this.center)?.id ?? null;
    }
}

/** Turns a decision from the six-times book into an action, on the next day unless the owner chooses another. */
export function AwarenessActionDialog({ awareness, date, note, placement, onClose }: {
    awareness: Awareness; date: string; note: AwarenessNote; placement: ActionPlacement; onClose: () => void;
}) {
    const [title, setTitle] = useState(() => (note.todo.trim() || note.nextTime.trim()).slice(0, 120));
    const [day, setDay] = useState(() => PlanningCalendar.addDays(date, 1));
    const [spaceId, setSpaceId] = useState(placement.spaces[0].id);
    const [compassItemId, setCompassItemId] = useState(() => CompassCells.suggest(placement, spaceId));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    function chooseSpace(next: number) {
        setSpaceId(next);
        setCompassItemId(CompassCells.suggest(placement, next));
    }

    async function save() {
        setBusy(true);
        setError("");

        try {
            await awareness.arrangeAction(date, note.id, { spaceId, date: day, title: title.trim(), compassItemId });

            placement.onArranged();
            onClose();
        } catch (reason) {
            console.error("Awareness action failed", reason);
            setError("行動沒有存到，輸入仍保留，請重試。");
            setBusy(false);
        }
    }

    return <Modal title="安排行動" initialFocusId="awareness-action" onClose={() => {
        if (!busy) {
            onClose();
        }
    }}>
        <fieldset disabled={busy}>
            <p className="muted awareness-target">針對：{note.negative || note.positive}</p>
            <label className="field" htmlFor="awareness-action">要做什麼<input id="awareness-action" maxLength={120} value={title} onChange={event => setTitle(event.target.value)}/></label>
            <div className="awareness-when">
                <label className="field">哪一天<input type="date" min={date} value={day} onChange={event => setDay(event.target.value)}/></label>
                <label className="field">空間<select value={spaceId} onChange={event => chooseSpace(Number(event.target.value))}>{placement.spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
            </div>
            <label className="field">放進九宮格<select value={compassItemId ?? ""} onChange={event => setCompassItemId(Number(event.target.value) || null)}>
                {CompassCells.list(placement, spaceId).map(cell => <option key={cell.id} value={cell.id}>{cell.label}</option>)}
                <option value="">不放九宮格</option>
            </select></label>
            <p className="muted">會出現在那一天的九宮格，可以打勾、排進時間表或延續。</p>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!title.trim() || !day} onClick={save}>{busy ? "儲存中…" : "安排"}</button></div>
        </fieldset>
    </Modal>;
}
