import { useState, type ReactNode } from "react";
import { AwarenessPicks, type AwarenessPick } from "../domain/AwarenessPicks.ts";
import type { AwarenessNote } from "../shared/AwarenessContracts.ts";
import { AwarenessNoteDialog } from "./AwarenessNoteDialog.tsx";
import type { Space } from "../shared/PlanningContracts.ts";
import { AwarenessActionDialog } from "./AwarenessActionDialog.tsx";
import type { Awareness } from "./useAwareness.ts";

/** Carries what the owner decided the day before to the top of the new day. */
export function NextTimeReminder({ awareness }: { awareness: Awareness }) {
    if (!awareness.days) {
        return null;
    }

    const { current, previous } = awareness.days;
    const decided = AwarenessPicks.picked(previous.notes, "isImprovement").map(note => ({ ...note, action: note.action?.date === current.date ? note.action : null })).filter(note => note.nextTime.trim() || note.action);
    if (!decided.length) {
        return null;
    }

    return <aside className="awareness-reminder" aria-label="前一天的決定">
        <strong>前一天的決定</strong>
        <ul>{decided.map(note => <li key={note.id}>
            <span className="muted">{note.negative}</span>
            {note.nextTime && <span>→ 下次：{note.nextTime}</span>}
            {note.action && <span>→ 今天要做：{note.action.title}{note.action.done && "（已完成）"}</span>}
        </li>)}</ul>
    </aside>;
}

/** PDCA A: from the day's moments, the owner picks a few and decides what to do about them, which may become work (D) on another day. */
export function AwarenessReview({ awareness, spaces, onArranged, journal, onJournal }: { awareness: Awareness; spaces: Space[]; onArranged: () => void; journal: string; onJournal: (text: string) => void }) {
    const [editing, setEditing] = useState<AwarenessNote>();
    const [arranging, setArranging] = useState<AwarenessNote>();

    const day = awareness.days?.current;
    if (!day?.notes.length) {
        return null;
    }

    const { date, notes, themes } = day;
    const extendedJournal = AwarenessPicks.addBestToJournal(journal, notes);
    const pick = (field: AwarenessPick) => (note: AwarenessNote, picked: boolean) => void awareness.change(date, note, { [field]: picked });

    return <section className="awareness" aria-label="六時書回顧">
        <div className="section-heading"><h3>A · 從六時書決定</h3><span className="muted">各最多 {AwarenessPicks.limit} 件，挑一件也可以</span></div>
        <div className="awareness-grid">
            <PickList title="今天最好的" field="isBest" notes={notes} onPick={pick("isBest")}>
                {AwarenessPicks.picked(notes, "isBest").length > 0 && <button type="button" disabled={extendedJournal === journal} onClick={() => onJournal(extendedJournal)}>{extendedJournal === journal ? "已在成功日記" : "帶入成功日記"}</button>}
            </PickList>
            <PickList title="最想改進的" field="isImprovement" notes={notes} onPick={pick("isImprovement")} renderDetail={note => <div className="awareness-next">
                {note.nextTime && <p>下次：{note.nextTime}</p>}
                <button type="button" className="plain awareness-add" onClick={() => setEditing(note)}>{note.nextTime ? "修改下次做法" : "＋ 寫下次怎麼做"}</button>
                {note.action ? <p>{note.action.date} 要做：{note.action.title}{note.action.done && "（已完成）"}</p>
                    : <button type="button" className="plain awareness-add" onClick={() => setArranging(note)}>＋ 安排行動</button>}
            </div>}/>
        </div>
        {editing && <AwarenessNoteDialog awareness={awareness} date={date} themes={themes} note={editing} focus="nextTime" onClose={() => setEditing(undefined)}/>}
        {arranging && <AwarenessActionDialog awareness={awareness} date={date} note={arranging} spaces={spaces} onArranged={onArranged} onClose={() => setArranging(undefined)}/>}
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
