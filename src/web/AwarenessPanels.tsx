import { useState } from "react";
import { AwarenessPicks } from "../domain/AwarenessPicks.ts";
import type { AwarenessDay, AwarenessNote } from "../shared/AwarenessContracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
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
        return AwarenessPicks.picked(previous.notes, "isImprovement")
            .map(note => ({ ...note, action: note.action?.date === current.date ? note.action : null }))
            .filter(note => note.nextTime.trim() || note.action);
    }
}

/** Sits in the day's heading: writing a thought takes one line, everything else is one tap away. */
export function AwarenessEntry({ client, awareness, date, onCaptured, onOpen }: {
    client: HTTPClient; awareness: Awareness; date: string; onCaptured: () => void; onOpen: (panel: AwarenessPanel) => void;
}) {
    const [saved, setSaved] = useState(false);
    const decided = awareness.days ? PreviousDecisions.read(awareness.days) : [];

    const links = <>
        <button type="button" onClick={() => onOpen(AwarenessPanel.Book)}>看六時書</button>
        {decided.length > 0 && <button type="button" onClick={() => onOpen(AwarenessPanel.Decisions)}>前一天的決定（{decided.length}）</button>}
        <span className="muted" role="status">{saved && "✓ 已記下"}</span>
    </>;

    return <section className="awareness-entry" aria-label="記念頭">
        {date === LocalClock.today() ? <CaptureForm id="awareness-entry" client={client} compact onSaved={() => {
            setSaved(true);
            onCaptured();
        }}><div className="awareness-links">{links}</div></CaptureForm> : <div className="awareness-links">{links}</div>}
    </section>;
}

export function AwarenessPanelDialog({ panel, awareness, spaces, journal, onJournal, onArranged, onClose }: {
    panel: AwarenessPanel; awareness: Awareness; spaces: Space[]; journal?: string;
    onJournal: (text: string) => void; onArranged: () => void; onClose: () => void;
}) {
    return <Modal title={panelTitles[panel]} wide={panel !== AwarenessPanel.Decisions} onClose={onClose}>
        {panel === AwarenessPanel.Book && <AwarenessBoard awareness={awareness}/>}
        {panel === AwarenessPanel.Review && <AwarenessReview awareness={awareness} spaces={spaces} journal={journal} onJournal={onJournal} onArranged={onArranged}/>}
        {panel === AwarenessPanel.Decisions && awareness.days && <DecisionList notes={PreviousDecisions.read(awareness.days)}/>}
    </Modal>;
}

function DecisionList({ notes }: { notes: AwarenessNote[] }) {
    return <ul className="awareness-decisions">{notes.map(note => <li key={note.id}>
        <p className="muted">{note.negative}</p>
        {note.nextTime && <p>下次：{note.nextTime}</p>}
        {note.action && <p>今天要做：{note.action.title}{note.action.done && "（已完成）"}</p>}
    </li>)}</ul>;
}
