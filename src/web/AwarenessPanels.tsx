import { useState } from "react";
import type { AwarenessDay, AwarenessNote } from "../shared/AwarenessContracts.ts";
import type { ActionPlacement } from "./AwarenessActionDialog.tsx";
import { AwarenessBoard } from "./AwarenessBoard.tsx";
import { CaptureForm } from "./AwarenessCapture.tsx";
import { AwarenessReview } from "./AwarenessReview.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { LocalClock } from "./LocalClock.ts";
import { Modal } from "./Modal.tsx";
import type { Awareness } from "./useAwareness.ts";

/** Parts of the six-times book that open on request, so the day itself stays compact. */
export enum AwarenessPanel { Book = 1, Review = 2, Decisions = 3 }

const panelTitles: Record<AwarenessPanel, string> = {
    [AwarenessPanel.Book]: "C · 六時書",
    [AwarenessPanel.Review]: "A · 從六時書決定",
    [AwarenessPanel.Decisions]: "前一天的決定",
};

/** What the owner decided the day before: how to act next time, and work arranged for this day. */
class PreviousDecisions {
    static read({ current, previous }: { current: AwarenessDay; previous: AwarenessDay }): AwarenessNote[] {
        return previous.notes
            .map(note => ({ ...note, nextTime: note.isImprovement ? note.nextTime.trim() : "", action: note.action?.date === current.date ? note.action : null }))
            .filter(note => note.nextTime || note.action);
    }
}

/** Sits in the day's heading: writing a thought takes one line, everything else is one tap away. */
export function AwarenessEntry({ client, awareness, date, onCaptured, onDraftChange, onOpen }: {
    client: HTTPClient; awareness: Awareness; date: string; onCaptured: () => void; onDraftChange: (hasDraft: boolean) => void; onOpen: (panel: AwarenessPanel) => void;
}) {
    const [saved, setSaved] = useState(false);
    // Decided once per opened day, so midnight does not take away a line being written.
    const [writable] = useState(() => date === LocalClock.today());
    const decided = awareness.days ? PreviousDecisions.read(awareness.days) : [];

    const links = <>
        <button type="button" onClick={() => onOpen(AwarenessPanel.Book)}>看六時書</button>
        {decided.length > 0 && <button type="button" onClick={() => onOpen(AwarenessPanel.Decisions)}>前一天的決定（{decided.length}）</button>}
        <span className="muted" role="status">{saved && "✓ 已記下"}</span>
    </>;

    return <section className="awareness-entry" aria-label="記念頭">
        {writable ? <CaptureForm id="awareness-entry" client={client} compact onDraftChange={onDraftChange} onSaved={() => {
            setSaved(true);
            onCaptured();
        }}><div className="awareness-links">{links}</div></CaptureForm> : <div className="awareness-links">{links}</div>}
    </section>;
}

export function AwarenessPanelDialog({ panel, awareness, placement, journal, onJournal, onClose }: {
    panel: AwarenessPanel; awareness: Awareness; placement: ActionPlacement; journal?: string;
    onJournal: (text: string) => void; onClose: () => void;
}) {
    return <Modal title={panelTitles[panel]} wide={panel !== AwarenessPanel.Decisions} onClose={onClose}>
        {panel === AwarenessPanel.Book && <AwarenessBoard awareness={awareness} placement={placement}/>}
        {panel === AwarenessPanel.Review && <AwarenessReview awareness={awareness} placement={placement} journal={journal} onJournal={onJournal}/>}
        {panel === AwarenessPanel.Decisions && awareness.days && <DecisionList notes={PreviousDecisions.read(awareness.days)}/>}
    </Modal>;
}

function DecisionList({ notes }: { notes: AwarenessNote[] }) {
    return <ul className="awareness-decisions">{notes.map(note => <li key={note.id}>
        <p className="muted">{note.negative || note.positive}</p>
        {note.nextTime && <p>下次：{note.nextTime}</p>}
        {note.action && <p>今天要做：{note.action.title}{note.action.done && "（已完成）"}</p>}
    </li>)}</ul>;
}
