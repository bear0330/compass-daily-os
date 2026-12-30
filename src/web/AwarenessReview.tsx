import { useState, type ReactNode } from "react";
import { AwarenessPicks, type AwarenessPick } from "../domain/AwarenessPicks.ts";
import type { AwarenessNote } from "../shared/AwarenessContracts.ts";
import { AwarenessNoteDialog } from "./AwarenessNoteDialog.tsx";
import type { Awareness } from "./useAwareness.ts";

/** Carries what the owner decided the day before into the new day. */
export function NextTimeReminder({ awareness }: { awareness: Awareness }) {
    const decided = AwarenessPicks.picked(awareness.days?.previous.notes ?? [], "isImprovement").filter(note => note.nextTime.trim());
    if (!decided.length) {
        return null;
    }

    return <aside className="awareness-reminder" aria-label="前一天決定的下次做法">
        <strong>前一天決定的下次做法</strong>
        <ul>{decided.map(note => <li key={note.id}><span className="muted">{note.negative}</span><span>→ {note.nextTime}</span></li>)}</ul>
        <p className="muted">今天可能在哪裡遇到？</p>
    </aside>;
}

/** PDCA A: from the day's moments, the owner picks the best ones and those to handle differently. */
export function AwarenessReview({ awareness, journal, onJournal }: { awareness: Awareness; journal: string; onJournal: (text: string) => void }) {
    const [editing, setEditing] = useState<AwarenessNote>();

    const day = awareness.days?.current;
    if (!day?.notes.length) {
        return null;
    }

    const { date, notes, themes } = day;
    const extendedJournal = AwarenessPicks.addBestToJournal(journal, notes);
    const pick = (field: AwarenessPick) => (note: AwarenessNote, picked: boolean) => void awareness.change(date, note, { [field]: picked });

    return <section className="awareness" aria-label="六時書回顧">
        <div className="section-heading"><h3>A · 從六時書挑出來</h3><span className="muted">各最多 {AwarenessPicks.limit} 件，挑一件也可以</span></div>
        <div className="awareness-grid">
            <PickList title="今天最好的" field="isBest" notes={notes} onPick={pick("isBest")}>
                {AwarenessPicks.picked(notes, "isBest").length > 0 && <button type="button" disabled={extendedJournal === journal} onClick={() => onJournal(extendedJournal)}>{extendedJournal === journal ? "已在成功日記" : "帶入成功日記"}</button>}
            </PickList>
            <PickList title="最想改進的" field="isImprovement" notes={notes} onPick={pick("isImprovement")} renderDetail={note => <div className="awareness-next">
                {note.nextTime && <p>下次：{note.nextTime}</p>}
                <button type="button" className="plain awareness-add" onClick={() => setEditing(note)}>{note.nextTime ? "修改下次做法" : "＋ 寫下次怎麼做"}</button>
            </div>}/>
        </div>
        {editing && <AwarenessNoteDialog awareness={awareness} date={date} themes={themes} note={editing} focus="nextTime" onClose={() => setEditing(undefined)}/>}
    </section>;
}

function PickList({ title, field, notes, onPick, renderDetail, children }: {
    title: string; field: AwarenessPick; notes: AwarenessNote[]; onPick: (note: AwarenessNote, picked: boolean) => void;
    renderDetail?: (note: AwarenessNote) => ReactNode; children?: ReactNode;
}) {
    const candidates = AwarenessPicks.candidates(notes, field);
    const full = AwarenessPicks.isFull(notes, field);

    return <div className="awareness-note" role="group" aria-label={title}>
        <h4>{title}</h4>
        {!candidates.length && <p className="muted">今天沒有這一類的記錄。</p>}
        {candidates.map(note => <div key={note.id}>
            <label className="awareness-todo"><input type="checkbox" checked={note[field]} disabled={full && !note[field]} onChange={event => onPick(note, event.target.checked)}/>{note[AwarenessPicks.sides[field]]}</label>
            {note[field] && renderDetail?.(note)}
        </div>)}
        {children}
    </div>;
}
