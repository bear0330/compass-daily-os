import type { PersonalDailyField, PersonalDailyValue, SpaceDailyValue } from "../shared/PersonalDailyContracts.ts";
import { SpaceDailyFields } from "./SpaceDailyFields.ts";

/** Identifies a field that holds two versions; itemId is a compass item or a PDCA phase. */
export type CombinedField = { spaceId: number | null; field: PersonalDailyField | "reflections"; itemId: number | null };

/** Versions of one record this editor has already seen (base) or sent without receiving an answer (attempted). */
export type KnownVersions<T> = { base: T; attempted?: T };

/** Reapplies one editor's unsaved changes to the latest saved day without discarding text from either side. */
export class DailyDraftMerge {
    static readonly divider = "\n\n──── 以下是這個視窗輸入的內容 ────\n\n";
    readonly combined: CombinedField[] = [];

    personal(known: KnownVersions<PersonalDailyValue>, local: PersonalDailyValue, latest: PersonalDailyValue): PersonalDailyValue {
        const text = (field: "journal" | "goal" | "success" | "moodNote") =>
            this.text({ spaceId: null, field, itemId: null }, this.pick(known, value => value[field]), local[field], latest[field]);
        const choice = <K extends "weather" | "mood" | "water" | "exercise">(field: K) =>
            local[field] === known.base[field] ? latest[field] : local[field];

        return {
            ...latest,
            journal: text("journal"), goal: text("goal"), success: text("success"), moodNote: text("moodNote"),
            weather: choice("weather"), mood: choice("mood"), water: choice("water"), exercise: choice("exercise"),
            pdca: latest.pdca.map(({ phase, content }) => {
                const read = (value: PersonalDailyValue) => value.pdca.find(item => item.phase === phase)!.content;

                return { phase, content: this.text({ spaceId: null, field: "pdca", itemId: phase }, this.pick(known, read), read(local), content) };
            }),
        };
    }

    space(spaceId: number, known: KnownVersions<SpaceDailyValue>, local: SpaceDailyValue, latest: SpaceDailyValue): SpaceDailyValue {
        const itemIds = new Set([...latest.reflections, ...local.reflections].map(item => item.itemId));
        const reflections = [...itemIds].map(itemId => {
            const read = (value: SpaceDailyValue) => value.reflections.find(item => item.itemId === itemId)?.content ?? "";

            return { itemId, content: this.text({ spaceId, field: "reflections", itemId }, this.pick(known, read), read(local), read(latest)) };
        });

        return SpaceDailyFields.normalize({
            journal: this.text({ spaceId, field: "journal", itemId: null }, this.pick(known, value => value.journal), local.journal, latest.journal),
            goal: this.text({ spaceId, field: "goal", itemId: null }, this.pick(known, value => value.goal), local.goal, latest.goal),
            reflections,
        });
    }

    private pick<T>(known: KnownVersions<T>, read: (value: T) => string): KnownVersions<string> {
        return { base: read(known.base), attempted: known.attempted && read(known.attempted) };
    }

    private text(field: CombinedField, known: KnownVersions<string>, local: string, latest: string) {
        if (latest === known.base || latest === known.attempted) {
            return local;
        }
        if (local === known.base) {
            return latest;
        }

        if (local.includes(latest)) {
            return local;
        }
        if (latest.includes(local)) {
            return latest;
        }

        this.combined.push(field);
        return latest + DailyDraftMerge.divider + local;
    }
}
