import { useState } from "react";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import type { AwarenessNote } from "../shared/AwarenessContracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import { Notice } from "./Fields.tsx";
import { Modal } from "./Modal.tsx";
import type { Awareness } from "./useAwareness.ts";

/** Turns a decision from the six-times book into an action, on the next day unless the owner chooses another. */
export function AwarenessActionDialog({ awareness, date, note, spaces, onArranged, onClose }: {
    awareness: Awareness; date: string; note: AwarenessNote; spaces: Space[]; onArranged: () => void; onClose: () => void;
}) {
    const [title, setTitle] = useState(() => (note.todo.trim() || note.nextTime.trim()).slice(0, 120));
    const [day, setDay] = useState(() => PlanningCalendar.addDays(date, 1));
    const [spaceId, setSpaceId] = useState(spaces[0].id);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save() {
        setBusy(true);
        setError("");

        try {
            await awareness.arrangeAction(date, note.id, { spaceId, date: day, title: title.trim() });

            onArranged();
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
            <p className="muted awareness-target">針對：{note.negative}</p>
            <label className="field" htmlFor="awareness-action">要做什麼<input id="awareness-action" maxLength={120} value={title} onChange={event => setTitle(event.target.value)}/></label>
            <div className="awareness-when">
                <label className="field">哪一天<input type="date" min={date} value={day} onChange={event => setDay(event.target.value)}/></label>
                <label className="field">放在<select value={spaceId} onChange={event => setSpaceId(Number(event.target.value))}>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
            </div>
            <p className="muted">會出現在那一天的今日安排，可以排進時間表、打勾或延續。</p>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!title.trim() || !day} onClick={save}>{busy ? "儲存中…" : "安排"}</button></div>
        </fieldset>
    </Modal>;
}
