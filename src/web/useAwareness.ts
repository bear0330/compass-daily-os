import { useEffect, useState } from "react";
import { AwarenessDraft, type AwarenessTextField } from "../domain/AwarenessDraft.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import type { AwarenessActionInput, AwarenessContent, AwarenessDay, AwarenessNote, AwarenessThemeUpdate } from "../shared/AwarenessContracts.ts";
import { DraftSaver, type Draft } from "./DraftSaver.ts";
import type { HTTPClient } from "./HTTPClient.ts";

type Days = { current: AwarenessDay; previous: AwarenessDay };
export type AwarenessSaveResult = { saved: AwarenessNote } | { draft: Draft<AwarenessContent>; combined: AwarenessTextField[] };
export type Awareness = ReturnType<typeof useAwareness>;

/** The owner's awareness notes for a day and the day before it. */
export function useAwareness(client: HTTPClient, date: string, revision: number) {
    const [days, setDays] = useState<Days>();
    const [reload, setReload] = useState(0);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        Promise.all([date, PlanningCalendar.addDays(date, -1)].map(day => client.readAwarenessDay(day))).then(([current, previous]) => {
            if (active) {
                setDays({ current, previous });
                setError("");
            }
        }).catch(reason => {
            console.error("Awareness read failed", reason);
            if (active) {
                setError("無法讀取六時書");
            }
        });

        return () => { active = false; };
    }, [client, date, revision, reload]);

    function refresh() {
        setReload(previous => previous + 1);
    }

    function updateNotes(day: string, change: (notes: AwarenessNote[]) => AwarenessNote[]) {
        const apply = (item: AwarenessDay) => item.date === day ? { ...item, notes: change(item.notes).sort((left, right) => left.minuteOfDay - right.minuteOfDay || left.id - right.id) } : item;

        setDays(previous => previous && { current: apply(previous.current), previous: apply(previous.previous) });
    }

    async function create(day: string, value: AwarenessContent): Promise<AwarenessSaveResult> {
        const saved = await client.createAwarenessNote(day, value);
        updateNotes(day, notes => [...notes, saved]);

        return { saved };
    }

    async function arrangeAction(day: string, id: number, action: AwarenessActionInput) {
        const saved = await client.arrangeAwarenessAction(day, id, action);
        updateNotes(day, notes => notes.map(note => note.id === id ? saved : note));
    }

    async function save(day: string, id: number, draft: Draft<AwarenessContent>): Promise<AwarenessSaveResult> {
        const result = await DraftSaver.save(draft, {
            send: ({ base, value }) => client.saveAwarenessNote(day, id, { expected: base, value }),
            readLatest: async () => {
                const latest = (await client.readAwarenessDay(day)).notes.find(note => note.id === id);
                if (!latest) {
                    throw new Error("Awareness note no longer exists");
                }

                return AwarenessDraft.of(latest);
            },
            merge: (known, local, latest) => AwarenessDraft.merge(known, local, latest),
        });

        if ("saved" in result) {
            updateNotes(day, notes => notes.map(note => note.id === id ? result.saved : note));
        }

        return result;
    }

    /** Changes a single choice, such as ticking a follow-up, and shows it before the server answers. */
    async function change(day: string, note: AwarenessNote, changes: Partial<AwarenessContent>) {
        const base = AwarenessDraft.of(note);
        setError("");

        updateNotes(day, notes => notes.map(item => item.id === note.id ? { ...item, ...changes } : item));

        try {
            await save(day, note.id, { base, value: { ...base, ...changes } });
        } catch (reason) {
            console.error("Awareness choice failed", reason);
            setError("這個選擇沒有存到，已重新讀取，請再試一次。");
            refresh();
        }
    }

    async function remove(day: string, id: number) {
        await client.deleteAwarenessNote(day, id);
        updateNotes(day, notes => notes.filter(note => note.id !== id));
    }

    async function saveThemes(update: AwarenessThemeUpdate) {
        const themes = await client.saveAwarenessThemes(update);
        setDays(previous => previous && { current: { ...previous.current, themes }, previous: { ...previous.previous, themes } });
    }

    return { days, error, refresh, create, arrangeAction, save, change, remove, saveThemes };
}
