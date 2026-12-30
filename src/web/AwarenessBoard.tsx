import { useState } from "react";
import type { AwarenessTextField } from "../domain/AwarenessDraft.ts";
import type { AwarenessDay, AwarenessNote } from "../shared/AwarenessContracts.ts";
import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { AwarenessActionDialog, type ActionPlacement } from "./AwarenessActionDialog.tsx";
import { AwarenessNoteDialog } from "./AwarenessNoteDialog.tsx";
import { AwarenessThemeDialog } from "./AwarenessThemeDialog.tsx";
import { Notice } from "./Fields.tsx";
import { LocalClock } from "./LocalClock.ts";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";
import type { Awareness } from "./useAwareness.ts";

type Editing = { note?: AwarenessNote; focus?: AwarenessTextField };

/** PDCA C: every moment noticed during the day, laid out like a page of the six-times book. */
export function AwarenessBoard({ awareness, placement }: { awareness: Awareness; placement: ActionPlacement }) {
    const [showsPrevious, setShowsPrevious] = useState(false);
    const [editing, setEditing] = useState<Editing>();
    const [arranging, setArranging] = useState<AwarenessNote>();
    const [choosingThemes, setChoosingThemes] = useState(false);

    const { days, error } = awareness;

    if (!days) {
        return <section className="awareness" aria-label="六時書">{error ? <><Notice error>{error}</Notice><button type="button" onClick={awareness.refresh}>重新讀取</button></> : <p className="muted" role="status">正在讀取六時書…</p>}</section>;
    }

    const day = showsPrevious ? days.previous : days.current;
    const [previousLabel, currentLabel] = days.current.date === LocalClock.today() ? ["昨天", "今天"] : ["前日", "當日"];

    return <section className="awareness" aria-label="六時書">
        <div className="awareness-tools">
            <button type="button" aria-pressed={showsPrevious} onClick={() => setShowsPrevious(true)}>{previousLabel}</button>
            <button type="button" aria-pressed={!showsPrevious} onClick={() => setShowsPrevious(false)}>{currentLabel}</button>
            <button type="button" onClick={() => setEditing({})}>＋ 補記</button>
            <button type="button" className="plain" onClick={() => setChoosingThemes(true)}>種子設定</button>
        </div>
        {error && <Notice error>{error}</Notice>}
        {day.notes.length ? <div className="awareness-grid">{day.notes.map(note => <NoteCard key={note.id} note={note} day={day} onEdit={focus => setEditing({ note, focus })} onArrange={() => setArranging(note)} onTodo={todoDone => awareness.change(day.date, note, { todoDone })}/>)}</div>
            : <p className="muted">{showsPrevious ? previousLabel : currentLabel}沒有記錄。念頭起來時，在頁面最上方或右下角記一筆，或按 Alt（Option）+ M。</p>}
        {editing && <AwarenessNoteDialog awareness={awareness} date={day.date} themes={day.themes} note={editing.note} focus={editing.focus} onClose={() => setEditing(undefined)}/>}
        {arranging && <AwarenessActionDialog awareness={awareness} date={day.date} note={arranging} placement={placement} onClose={() => setArranging(undefined)}/>}
        {choosingThemes && <AwarenessThemeDialog awareness={awareness} themes={day.themes} onClose={() => setChoosingThemes(false)}/>}
    </section>;
}

function NoteCard({ note, day, onEdit, onArrange, onTodo }: { note: AwarenessNote; day: AwarenessDay; onEdit: (focus?: AwarenessTextField) => void; onArrange: () => void; onTodo: (done: boolean) => void }) {
    const time = TimeBlockLayout.format(note.minuteOfDay);
    const theme = day.themes.find(item => item.id === note.themeId);
    // Once arranged, the action carries the completion of the same follow-up.
    const hasOwnTodo = !!note.todo && note.action?.title !== note.todo.trim();

    return <article className="awareness-note" aria-label={time + " 的記錄"}>
        <header><time>{time}</time><span>{theme?.name}</span><ActionIconButton icon={ActionIcon.Edit} label={"編輯 " + time + " 的記錄"} onClick={() => onEdit()}/></header>
        {note.positive && <p data-side="positive"><span aria-label="善念">＋</span>{note.positive}</p>}
        {note.negative && <p data-side="negative"><span aria-label="煩惱">－</span>{note.negative}</p>}
        {hasOwnTodo && <label className="awareness-todo"><input type="checkbox" checked={note.todoDone} onChange={event => onTodo(event.target.checked)}/>{note.todo}</label>}
        {note.action && <p className="awareness-arranged">{note.action.date} 要做：{note.action.title}{note.action.done && "（已完成）"}</p>}
        {!note.todo && !note.action && <button type="button" className="plain awareness-add" onClick={() => onEdit("todo")}>＋ 要做的</button>}
        {hasOwnTodo && !note.todoDone && !note.action && <button type="button" className="plain awareness-add" onClick={onArrange}>→ 安排到九宮格</button>}
    </article>;
}
