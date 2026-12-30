import { useEffect, useState, type FormEvent } from "react";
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

/** Records a passing thought from any page, at the moment it arises. */
export function AwarenessCapture({ client, onCaptured }: { client: HTTPClient; onCaptured: () => void }) {
    const [open, setOpen] = useState(false);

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
    const [line, setLine] = useState("");
    const [chosen, setChosen] = useState<Side>("positive");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const { side, text } = CapturedLine.read(line, chosen);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!text || busy) {
            return;
        }

        setBusy(true);
        setError("");

        try {
            await client.createAwarenessNote(LocalClock.today(), { ...AwarenessDraft.empty(LocalClock.currentMinute()), [side]: text });

            onCaptured();
            onClose();
        } catch (reason) {
            console.error("Awareness capture failed", reason);
            setError("沒有存到，文字還在，請再按一次。");
            setBusy(false);
        }
    }

    return <Modal title="記下剛才的念頭" onClose={onClose} initialFocusId="awareness-line">
        <form onSubmit={save}>
            <label className="field" htmlFor="awareness-line">什麼念頭，對誰，什麼事
                <input id="awareness-line" autoComplete="off" value={line} placeholder="例如：不耐煩，開會，被打斷" onChange={event => setLine(event.target.value)}/>
            </label>
            <div className="awareness-sides" role="radiogroup" aria-label="善念或煩惱">
                {(Object.keys(sideLabels) as Side[]).map(item => <label key={item} data-side={item}>
                    <input type="radio" name="awareness-side" checked={item === side} onChange={() => {
                        setChosen(item);
                        setLine(text);
                    }}/>{sideLabels[item]}
                </label>)}
            </div>
            <p className="muted">按 Enter 儲存。用「-」開頭就是煩惱；種子和要做的事，之後再補。</p>
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button className="primary" disabled={!text || busy}>{busy ? "儲存中…" : "儲存"}</button></div>
        </form>
    </Modal>;
}
