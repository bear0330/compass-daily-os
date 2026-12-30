import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AwarenessDraft } from "../domain/AwarenessDraft.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { LocalClock } from "./LocalClock.ts";
import { Modal } from "./Modal.tsx";
import { Notice } from "./Fields.tsx";

type Side = "positive" | "negative";

const sideLabels: Record<Side, string> = { positive: "＋ 善念", negative: "－ 煩惱" };

/** A line may start with its own sign, so the side can be chosen without leaving the keyboard. */
class CapturedLine {
    private static readonly signs: [RegExp, Side][] = [[/^\s*[+＋]\s*/, "positive"], [/^\s*[-－]\s*/, "negative"]];

    static read(line: string, chosen: Side) {
        const [pattern, side] = this.signs.find(([sign]) => sign.test(line)) ?? [/^\s*/, chosen];

        return { side, text: line.replace(pattern, "").trimEnd() };
    }
}

/** The home-screen shortcut opens the app directly on a new line. */
class CaptureShortcut {
    private static readonly parameter = "capture";

    static requested() {
        return new URLSearchParams(window.location.search).has(this.parameter);
    }

    /** Reloading later opens the day as usual. */
    static forget() {
        window.history.replaceState(null, "", window.location.pathname);
    }
}

/** Records a passing thought from any page, at the moment it arises. */
export function AwarenessCapture({ client, onCaptured }: { client: HTTPClient; onCaptured: () => void }) {
    const [open, setOpen] = useState(() => CaptureShortcut.requested());

    useEffect(() => {
        if (CaptureShortcut.requested()) {
            CaptureShortcut.forget();
        }
    }, []);

    useEffect(() => {
        const openByShortcut = (event: KeyboardEvent) => {
            if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyM") {
                event.preventDefault();
                setOpen(true);
            }
        };

        window.addEventListener("keydown", openByShortcut);

        return () => window.removeEventListener("keydown", openByShortcut);
    }, []);

    return <>
        <button type="button" className="awareness-capture" title="記下剛才的念頭（Alt 或 Option + M）" onClick={() => setOpen(true)}>＋ 記一筆</button>
        {open && <CaptureDialog client={client} onCaptured={onCaptured} onClose={() => setOpen(false)}/>}
    </>;
}

function CaptureDialog({ client, onCaptured, onClose }: { client: HTTPClient; onCaptured: () => void; onClose: () => void }) {
    return <Modal title="記下剛才的念頭" onClose={onClose} initialFocusId="awareness-dialog-line">
        <CaptureForm id="awareness-dialog" client={client} onCancel={onClose} onSaved={() => {
            onCaptured();
            onClose();
        }}/>
    </Modal>;
}

/** One line, its side and an optional follow-up. The compact form fits beside other controls; children join its small row. */
export function CaptureForm({ id, client, onSaved, onDraftChange, onCancel, compact = false, children }: {
    id: string; onDraftChange?: (hasDraft: boolean) => void; client: HTTPClient; onSaved: () => void; onCancel?: () => void; compact?: boolean; children?: ReactNode;
}) {
    const [line, setLine] = useState("");
    const [chosen, setChosen] = useState<Side>("positive");
    const [todo, setTodo] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const { side, text } = CapturedLine.read(line, chosen);
    const hasDraft = !!(line || todo);

    useEffect(() => {
        onDraftChange?.(hasDraft);

        return () => onDraftChange?.(false);
    }, [hasDraft]);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!text || busy) {
            return;
        }

        setBusy(true);
        setError("");

        try {
            await client.createAwarenessNote(LocalClock.today(), { ...AwarenessDraft.empty(LocalClock.currentMinute()), [side]: text, todo: todo?.trim() ?? "" });

            setLine("");
            setTodo(undefined);
            onSaved();
        } catch (reason) {
            console.error("Awareness capture failed", reason);
            setError("沒有存到，文字還在，請再按一次。");
        } finally {
            setBusy(false);
        }
    }

    const submit = <button className="primary" disabled={!text || busy}>{busy ? "儲存中…" : "記下"}</button>;

    return <form className="awareness-form" data-compact={compact} onSubmit={save}>
        <div className="awareness-line">
            <input id={id + "-line"} aria-label="剛才的念頭" autoComplete="off" enterKeyHint="done" value={line} placeholder="剛才的念頭，例如：不耐煩，開會，被打斷" onChange={event => setLine(event.target.value)}/>
            <div className="awareness-sides" role="radiogroup" aria-label="善念或煩惱">
                {(Object.keys(sideLabels) as Side[]).map(item => <label key={item} title={sideLabels[item]}>
                    <input type="radio" name={id + "-side"} aria-label={sideLabels[item]} checked={item === side} onChange={() => {
                        setChosen(item);
                        setLine(text);
                    }}/>{compact ? sideLabels[item].slice(0, 1) : sideLabels[item]}
                </label>)}
            </div>
            {compact && submit}
        </div>
        {todo !== undefined && <input id={id + "-todo"} aria-label="要做的" autoFocus autoComplete="off" value={todo} placeholder="要做的（選填）" onChange={event => setTodo(event.target.value)}/>}
        {error && <Notice error>{error}</Notice>}
        <div className="awareness-form-actions">
            {todo === undefined && <button type="button" className="plain" onClick={() => setTodo("")}>＋ 要做的</button>}
            {children}
            {onCancel && <button type="button" onClick={onCancel}>取消</button>}
            {!compact && submit}
        </div>
    </form>;
}
