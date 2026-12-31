import { useEffect, useState } from "react";

/** Reads data again whenever a dependency changes, and ignores an answer that arrives too late. */
export function useRemoteData<T>(read: () => Promise<T>, dependencies: unknown[]) {
    const [data, setData] = useState<T>();
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        read().then(value => {
            if (active) {
                setData(value);
                setFailed(false);
            }
        }).catch(reason => {
            console.error("Remote read failed", reason);
            if (active) {
                setFailed(true);
            }
        });

        return () => { active = false; };
    }, dependencies);

    return { data, failed };
}
