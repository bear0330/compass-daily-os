import { useEffect, useState } from "react";
import type { Compass } from "../shared/Contracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import type { PersonalDailyField, PersonalDailyState, PersonalDailyValue, SpaceDailyValue } from "../shared/PersonalDailyContracts.ts";
import { SpaceDailyFields } from "../domain/SpaceDailyFields.ts";
import { HTTPClient } from "./HTTPClient.ts";

type SpaceDraft = { expected: SpaceDailyValue; value: SpaceDailyValue };
type Workday = { state: PersonalDailyState; value: PersonalDailyValue; spaces: Map<number, SpaceDraft>; resolved: boolean };

export function usePersonalWorkday(client: HTTPClient, date: string, spaces: Space[], settingsRevision: number) {
    const [day, setDay] = useState<Workday>();
    const [compasses, setCompasses] = useState(new Map<number, Compass[]>());
    const [reload, setReload] = useState(0);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [compassError, setCompassError] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState(false);
    const spaceIds = spaces.map(space => space.id).join(",");

    useEffect(() => {
        let active = true;
        setDay(undefined);
        setLoadError("");
        setMessage("");

        Promise.all([client.readPersonalDaily(date), Promise.all(spaces.map(async space => {
            const value = SpaceDailyFields.normalize(await client.readDaily(space.id, date));
            return [space.id, { expected: value, value }] as const;
        }))]).then(([state, entries]) => {
            if (active) {
                setDay({ state, value: state.value, spaces: new Map(entries), resolved: false });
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

    function update(value: PersonalDailyValue) {
        setDay(previous => previous && { ...previous, value });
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
            setDay({ state, value: state.value, resolved: false, spaces: new Map([...day.spaces].map(([id, draft]) => [id, { expected: draft.value, value: draft.value }])) });
            setError(false);
            setMessage("今日紀錄已儲存");
        } catch (reason) {
            console.error("Personal day save failed", reason);
            setError(true);
            setMessage("儲存未完成。輸入仍保留，請確認是否有其他視窗修改後重試。");
        } finally {
            setBusy(false);
        }
    }

    return { day, compasses, dirty, busy, loadError: loadError || compassError, message, error, update, updateSpace, resolve, save, reload: () => setReload(value => value + 1) };
}
