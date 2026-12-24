import { useEffect, useState } from "react";
import type { Compass } from "../shared/Contracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import type { PersonalDailyField, PersonalDailyState, PersonalDailyValue, SpaceDailyValue } from "../shared/PersonalDailyContracts.ts";
import { DailyDraftMerge, type CombinedField } from "../domain/DailyDraftMerge.ts";
import { SpaceDailyFields } from "../domain/SpaceDailyFields.ts";
import { HTTPClient, HTTPError } from "./HTTPClient.ts";

type SpaceDraft = { expected: SpaceDailyValue; value: SpaceDailyValue };
type SavedDay = { state: PersonalDailyState; spaces: Map<number, SpaceDailyValue> };
type Submission = { value: PersonalDailyValue; spaces: Map<number, SpaceDailyValue> };
type Workday = {
    state: PersonalDailyState; value: PersonalDailyValue; spaces: Map<number, SpaceDraft>; resolved: boolean;
    /** The last submission whose outcome is unknown, such as after a lost connection. */
    attempted?: Submission;
    /** Fields that currently hold two versions for the owner to tidy up. */
    combined: CombinedField[];
};

class WorkdayDraft {
    static async readLatest(client: HTTPClient, date: string, spaces: Space[]): Promise<SavedDay> {
        const [state, entries] = await Promise.all([client.readPersonalDaily(date), Promise.all(spaces.map(async space =>
            [space.id, SpaceDailyFields.normalize(await client.readDaily(space.id, date))] as const))]);

        return { state, spaces: new Map(entries) };
    }

    static open({ state, spaces }: SavedDay): Workday {
        return { state, value: state.value, spaces: new Map([...spaces].map(([id, value]) => [id, { expected: value, value }])), resolved: false, combined: [] };
    }

    /** Moves unsaved changes onto the latest saved day, so they can be saved next. */
    static rebase(draft: Workday, latest: SavedDay): Workday {
        const merge = new DailyDraftMerge();
        const value = merge.personal({ base: draft.state.value, attempted: draft.attempted?.value }, draft.value, latest.state.value);
        const spaces = new Map([...latest.spaces].map(([id, saved]) => {
            const local = draft.spaces.get(id);
            const merged = local ? merge.space(id, { base: local.expected, attempted: draft.attempted?.spaces.get(id) }, local.value, saved) : saved;

            return [id, { expected: saved, value: merged }];
        }));

        return { state: latest.state, value, spaces, resolved: draft.resolved && latest.state.conflictFields.length > 0, combined: [...draft.combined, ...merge.combined] };
    }

    static submission(draft: Workday): Submission {
        return { value: draft.value, spaces: new Map([...draft.spaces].map(([id, { value }]) => [id, value])) };
    }

    static serialize(draft: Workday) {
        return JSON.stringify({ ...draft, spaces: [...draft.spaces], attempted: draft.attempted && { ...draft.attempted, spaces: [...draft.attempted.spaces] } });
    }

    static parse(stored: string): Workday {
        const saved = JSON.parse(stored);

        return { ...saved, spaces: new Map(saved.spaces), attempted: saved.attempted && { ...saved.attempted, spaces: new Map(saved.attempted.spaces) }, combined: saved.combined ?? [] };
    }
}

export function usePersonalWorkday(client: HTTPClient, date: string, spaces: Space[], settingsRevision: number) {
    const [day, setDay] = useState<Workday>();
    const [compasses, setCompasses] = useState(new Map<number, Compass[]>());
    const [reload, setReload] = useState(0);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [compassError, setCompassError] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState(false);
    const [storageError, setStorageError] = useState(false);
    const spaceIds = spaces.map(space => space.id).join(",");

    useEffect(() => {
        let active = true;
        setDay(undefined);
        setLoadError("");
        setMessage("");

        WorkdayDraft.readLatest(client, date, spaces).then(latest => {
            if (active) {
                let stored: string | null = null;
                try {
                    stored = sessionStorage.getItem("compass-workday-" + date);
                } catch {
                    setStorageError(true);
                }

                setDay(stored ? WorkdayDraft.rebase(WorkdayDraft.parse(stored), latest) : WorkdayDraft.open(latest));
            }
        }).catch(reason => {
            console.error("Personal day load failed", reason);
            if (active) {
                setLoadError("無法讀取今日工作台");
            }
        });

        return () => { active = false; };
    }, [client, date, spaceIds, reload]);

    useEffect(() => {
        let active = true;
        setCompassError("");

        Promise.all(spaces.map(async space => [space.id, await client.listCompasses(space.id)] as const)).then(entries => {
            if (active) {
                setCompasses(new Map(entries));
            }
        }).catch(reason => {
            console.error("Compass load failed", reason);
            if (active) {
                setCompassError("無法讀取方向羅盤");
            }
        });

        return () => { active = false; };
    }, [client, spaceIds, settingsRevision, reload]);

    const changedSpaces = day ? [...day.spaces].filter(([, draft]) => !SpaceDailyFields.equal(draft.expected, draft.value)) : [];
    const dirty = !!day && (day.resolved || JSON.stringify(day.value) !== JSON.stringify(day.state.value) || changedSpaces.length > 0);

    useEffect(() => {
        if (!day || day.state.date !== date) {
            return;
        }

        const key = "compass-workday-" + date;
        try {
            if (dirty) {
                sessionStorage.setItem(key, WorkdayDraft.serialize(day));
            } else {
                sessionStorage.removeItem(key);
            }

            setStorageError(false);
        } catch {
            setStorageError(true);
        }
    }, [date, day, dirty]);

    useEffect(() => {
        if (!dirty || busy || error || !day || day.state.date !== date || (day.state.conflictFields.length > 0 && !day.resolved)) {
            return;
        }

        const timer = window.setTimeout(() => void save(), 800);
        return () => window.clearTimeout(timer);
    }, [date, day, dirty, busy, error]);

    function update(value: PersonalDailyValue) {
        setDay(previous => previous && { ...previous, value });
        setError(false);
        setMessage("");
    }

    function updateSpace(spaceId: number, value: SpaceDailyValue) {
        setDay(previous => {
            if (!previous) {
                return previous;
            }

            const drafts = new Map(previous.spaces);
            const expected = drafts.get(spaceId)!.expected;
            drafts.set(spaceId, { expected, value });

            return { ...previous, spaces: drafts };
        });
        setError(false);
        setMessage("");
    }

    function resolve(value: PersonalDailyValue, fields: PersonalDailyField[]) {
        setDay(previous => {
            if (!previous || previous.state.conflictFields.some(field => !fields.includes(field))) {
                return previous;
            }

            return { ...previous, value, resolved: true };
        });
        setMessage("");
    }

    async function save() {
        if (!day || busy || (day.state.conflictFields.length && !day.resolved)) {
            return;
        }

        setBusy(true);
        setMessage("");
        try {
            const state = await client.savePersonalDaily(date, {
                expectedRevision: day.state.revision, value: day.value, resolveMigration: day.resolved,
                spaces: changedSpaces.map(([spaceId, draft]) => ({ spaceId, ...draft })),
            });
            setDay(previous => previous && previous.state.date === date ? {
                combined: previous.combined, state, value: previous.value, resolved: false,
                spaces: new Map([...previous.spaces].map(([id, draft]) => [id, { expected: day.spaces.get(id)?.value ?? draft.expected, value: draft.value }])),
            } : previous);
            setError(false);
            setMessage("今日紀錄已儲存");
        } catch (reason) {
            if (reason instanceof HTTPError && reason.status === 409 && await rebase()) {
                return;
            }

            console.error("Personal day save failed", reason);
            setDay(previous => previous && previous.state.date === date ? { ...previous, attempted: WorkdayDraft.submission(day) } : previous);
            setError(true);
            setMessage("儲存未完成。輸入仍保留，請檢查網路連線後重試。");
        } finally {
            setBusy(false);
        }
    }

    /** Another device or assistant saved first: combine both, then the automatic save continues. */
    async function rebase() {
        try {
            const latest = await WorkdayDraft.readLatest(client, date, spaces);
            setDay(previous => previous && previous.state.date === date ? WorkdayDraft.rebase(previous, latest) : previous);
            setError(false);
            return true;
        } catch (reason) {
            console.error("Personal day refresh failed", reason);
            return false;
        }
    }

    function dismissCombined() {
        setDay(previous => previous && { ...previous, combined: [] });
    }

    return { day, compasses, dirty, busy, loadError: loadError || compassError, message, error, storageError, update, updateSpace, resolve, save, dismissCombined, reload: () => setReload(value => value + 1) };
}
