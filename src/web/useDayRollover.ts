import { useEffect, useRef, useState } from "react";
import { LocalClock } from "./LocalClock.ts";

/** Coming back sooner continues the same sitting, such as an evening review that runs past midnight. */
const newSittingMilliseconds = 60 * 60 * 1000;

/** A phone keeps the app in memory for days, so returning to it refreshes the day and moves on from an old one. */
export function useDayRollover({ date, editing, onResume, onNewDay }: { date: string; editing: boolean; onResume: () => void; onNewDay: (today: string) => void }) {
    const [openedDay, setOpenedDay] = useState(() => LocalClock.today());
    const leftAt = useRef<number>(undefined);

    useEffect(() => {
        const change = () => {
            if (document.visibilityState === "hidden") {
                leftAt.current = Date.now();
                return;
            }

            onResume();

            const today = LocalClock.today();
            const newSitting = leftAt.current !== undefined && Date.now() - leftAt.current >= newSittingMilliseconds;
            const unfinished = editing || document.querySelector("dialog[open]") !== null;

            if (!newSitting || unfinished || today === openedDay) {
                return;
            }

            setOpenedDay(today);

            if (date === openedDay) {
                onNewDay(today);
            }
        };

        document.addEventListener("visibilitychange", change);

        return () => document.removeEventListener("visibilitychange", change);
    }, [date, editing, openedDay, onResume, onNewDay]);
}
