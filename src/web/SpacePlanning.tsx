import { useEffect, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { PlanningBoard } from "./PlanningBoard.tsx";
import { Notice } from "./Fields.tsx";

export function SpacePlanning({ client, date }: { client: HTTPClient; date: string }) {
    const [spaces, setSpaces] = useState<Space[]>([]);
    const [spaceId, setSpaceId] = useState<number>();
    const [error, setError] = useState("");
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState("");

    useEffect(() => {
        client.listSpaces().then(items => {
            setSpaces(items);
            setSpaceId(items[0]?.id);
        }).catch(reason => {
            console.error("Space load failed", reason);
            setError("無法讀取空間");
        });
    }, [client]);

    async function create() {
        try {
            const space = await client.createSpace(name, null);
            setSpaces(previous => [...previous, space]);
            setSpaceId(space.id);
            setName("");
            setCreating(false);
        } catch (reason) {
            console.error("Space creation failed", reason);
            setError("新增空間失敗");
        }
    }

    const selected = spaces.find(space => space.id === spaceId);
    return <>
        <section className="section planning-toolbar">
            <label>管理空間 <select aria-label="管理空間" value={spaceId ?? ""} onChange={event => {
                if (window.confirm("切換空間？請先確認已儲存草稿。")) {
                    setSpaceId(Number(event.target.value));
                }
            }}>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
            <button onClick={() => setCreating(value => !value)}>＋ 新增空間</button>
            {creating && <div className="goal-actions"><input aria-label="空間名稱" value={name} onChange={event => setName(event.target.value)}/><button disabled={!name.trim()} onClick={create}>建立</button></div>}
            {error && <Notice error>{error}</Notice>}
        </section>
        {selected && <PlanningBoard key={selected.id} client={client} space={selected} date={date}/>}
    </>;
}
