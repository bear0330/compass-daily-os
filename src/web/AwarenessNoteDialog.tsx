import { useState } from "react";
import { AwarenessDraft, type AwarenessTextField } from "../domain/AwarenessDraft.ts";
import type { AwarenessContent, AwarenessNote, AwarenessTheme } from "../shared/AwarenessContracts.ts";
import type { Draft } from "./DraftSaver.ts";
import { CombinedTextNotice, Notice, TextField } from "./Fields.tsx";
import { LocalClock } from "./LocalClock.ts";
import { Modal } from "./Modal.tsx";
import { TimeBlockLayout } from "./TimeBlockLayout.ts";
import type { Awareness } from "./useAwareness.ts";

const textLabels: Record<AwarenessTextField, string> = { positive: "＋ 善念", negative: "－ 煩惱", todo: "要做的（24 小時內做得到的小事）", nextTime: "下次遇到時，我會…" };

export function AwarenessNoteDialog({ awareness, date, themes, note, focus = "positive", onClose }: {
    awareness: Awareness; date: string; themes: AwarenessTheme[]; note?: AwarenessNote; focus?: AwarenessTextField; onClose: () => void;
}) {
    const [draft, setDraft] = useState<Draft<AwarenessContent>>(() => {
        const content = note ? AwarenessDraft.of(note) : AwarenessDraft.empty(LocalClock.currentMinute());

        return { base: content, value: content };
    });
    const [combined, setCombined] = useState<AwarenessTextField[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const { value } = draft;
    const recorded = !!(value.positive.trim() || value.negative.trim());

    function update(changes: Partial<AwarenessContent>) {
        setDraft(previous => ({ ...previous, value: { ...previous.value, ...changes } }));
    }

    async function run(operation: () => Promise<void>) {
        setBusy(true);
        setError("");

        try {
            await operation();
        } catch (reason) {
            console.error("Awareness note operation failed", reason);
            setDraft(previous => ({ ...previous, attempted: draft.value }));
            setError("沒有存到，輸入仍保留，請重試。");
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        const result = note ? await awareness.save(date, note.id, draft) : await awareness.create(date, value);

        if ("draft" in result) {
            setDraft(result.draft);
            setCombined(result.combined);
            return;
        }

        onClose();
    }

    async function remove(id: number) {
        if (window.confirm("刪除這一筆？刪除後無法復原。")) {
            await awareness.remove(date, id);
            onClose();
        }
    }

    const field = (name: AwarenessTextField) => <TextField id={"awareness-" + name} label={textLabels[name]} rows={2} compact value={value[name]} onChange={text => update({ [name]: text })}/>;

    return <Modal title={note ? "編輯這一筆" : "補記一筆"} initialFocusId={"awareness-" + focus} onClose={() => {
        if (!busy) {
            onClose();
        }
    }}>
        <fieldset disabled={busy}>
            <div className="awareness-when">
                <label className="field">時間<input type="time" required value={TimeBlockLayout.format(value.minuteOfDay)} onChange={event => {
                    if (event.target.value) {
                        update({ minuteOfDay: LocalClock.minuteOf(event.target.value) });
                    }
                }}/></label>
                <label className="field">種子<select value={value.themeId ?? ""} onChange={event => update({ themeId: Number(event.target.value) || null })}>
                    <option value="">之後再選</option>
                    {themes.filter(theme => !theme.archived || theme.id === value.themeId).map(theme => <option key={theme.id} value={theme.id}>{theme.name}</option>)}
                </select></label>
            </div>
            {field("positive")}
            {field("negative")}
            {field("todo")}
            {value.isImprovement && field("nextTime")}
            {combined.length > 0 && <CombinedTextNotice names={combined.map(name => textLabels[name])}/>}
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions">
                {note && <button type="button" className="plain" onClick={() => run(() => remove(note.id))}>刪除</button>}
                <button type="button" onClick={onClose}>取消</button>
                <button type="button" className="primary" disabled={!recorded} onClick={() => run(save)}>{busy ? "儲存中…" : "儲存"}</button>
            </div>
        </fieldset>
    </Modal>;
}
