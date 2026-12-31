import { useState } from "react";
import { BottleneckDraft } from "../domain/BottleneckDraft.ts";
import { BottleneckTimeline } from "../domain/BottleneckTimeline.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { BottleneckChange, bottleneckChangeLabels, type Bottleneck, type BottleneckContent, type BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { Scale } from "../shared/PlanningContracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import { DraftSaver, type Draft } from "./DraftSaver.ts";
import { CombinedTextNotice, Notice, TextField } from "./Fields.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";

const fieldLabels = { content: "現在最擋路的是什麼？（只寫一個）", evidence: "從什麼事實看出來？", nextAction: "我自己能做的下一步" };
const changes = [BottleneckChange.Continued, BottleneckChange.Resolved, BottleneckChange.Replaced];

export class BottleneckPeriodTitle {
    static of({ scale, period }: BottleneckPeriod) {
        if (scale === Scale.Month) {
            return period.slice(0, 4) + " 年 " + Number(period.slice(5, 7)) + " 月";
        }

        return PlanningCalendar.weekBounds(period).map(date => Number(date.slice(5, 7)) + "/" + Number(date.slice(8))).join("–") + " 當週";
    }
}

export function BottleneckDialog({ client, spaceId, target, timeline, goalTitles = [], onSaved, onClose }: {
    client: HTTPClient; spaceId: number; target: BottleneckPeriod; timeline: BottleneckTimeline; goalTitles?: string[];
    onSaved: (value: Bottleneck) => void; onClose: () => void;
}) {
    const previous = timeline.before(target);
    const [draft, setDraft] = useState<Draft<BottleneckContent>>(() => {
        const base = BottleneckDraft.of(timeline.at(target));
        return { base, value: base };
    });
    const [combined, setCombined] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);

    const { value } = draft;
    const answered = !previous || value.change !== null;
    const ready = answered && [value.content, value.evidence, value.nextAction].every(text => text.trim());

    function update(next: Partial<BottleneckContent>) {
        setDraft(current => ({ ...current, value: { ...current.value, ...next } }));
    }

    /** A continuing bottleneck keeps its wording; a new one starts from an empty page. */
    function choose(change: BottleneckChange) {
        const known = BottleneckDraft.of(previous);
        if (change === BottleneckChange.Continued) {
            update({ ...known, change });
            return;
        }

        update(value.content === known.content ? { ...BottleneckDraft.empty, change } : { change });
    }

    async function save() {
        setBusy(true);
        setError(false);

        try {
            const result = await DraftSaver.save(draft, {
                send: ({ base, value: content }) => client.saveBottleneck(spaceId, { ...target, expected: StructuredValue.equals(base, BottleneckDraft.empty) ? null : base, value: content }),
                readLatest: async () => BottleneckDraft.of(new BottleneckTimeline(await client.listBottlenecks(spaceId)).at(target)),
                merge: (known, local, latest) => BottleneckDraft.merge(known, local, latest),
            });

            if ("draft" in result) {
                setDraft(result.draft);
                setCombined(result.combined.map(field => fieldLabels[field]));
                return;
            }

            onSaved(result.saved);
        } catch (reason) {
            console.error("Bottleneck save failed", reason);
            setDraft(current => ({ ...current, attempted: draft.value }));
            setError(true);
        } finally {
            setBusy(false);
        }
    }

    return <Modal title={BottleneckPeriodTitle.of(target) + "的瓶頸"} onClose={() => { if (!busy) { onClose(); } }}>
        <fieldset disabled={busy} className="bottleneck-form">
            {goalTitles.length > 0 && <p className="muted">目標：{goalTitles.join("、")}</p>}
            {previous && <>
                <div className="bottleneck-previous"><small>上次寫的瓶頸</small><p>{previous.content}</p></div>
                <div className="bottleneck-choices" role="group" aria-label="上次的瓶頸現在怎麼樣？">
                    <span>現在怎麼樣？</span>
                    {changes.map(change => <button type="button" key={change} aria-pressed={value.change === change} onClick={() => choose(change)}>{bottleneckChangeLabels[change]}</button>)}
                </div>
            </>}
            {answered && value.change !== BottleneckChange.Continued && <>
                <p className="muted">從目標倒著往回想：哪一步最先跟不上，那就是瓶頸。還不確定，就先寫最可能的那個。</p>
                <TextField id="bottleneck-content" label={fieldLabels.content} rows={2} value={value.content} onChange={content => update({ content })}/>
                <TextField id="bottleneck-evidence" label={fieldLabels.evidence} rows={2} value={value.evidence} onChange={evidence => update({ evidence })}/>
            </>}
            {answered && <TextField id="bottleneck-next" label={fieldLabels.nextAction} rows={2} value={value.nextAction} onChange={nextAction => update({ nextAction })}/>}
            {combined.length > 0 && <CombinedTextNotice names={combined}/>}
            {error && <Notice error>瓶頸未儲存，請重試。</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!ready} onClick={save}>{busy ? "儲存中…" : "儲存瓶頸"}</button></div>
        </fieldset>
    </Modal>;
}
