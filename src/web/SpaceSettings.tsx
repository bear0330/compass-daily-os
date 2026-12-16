import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { useState } from "react";
import type { PlanningState, Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function SpaceSettings({ client, space, state, onChange }: { client: HTTPClient; space: Space; state: PlanningState; onChange: (state: PlanningState) => void }) {
    const [name, setName] = useState("");
    const [labelName, setLabelName] = useState("");
    const [color, setColor] = useState("#176b68");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setError("");
        try {
            await action();
        } catch (reason) {
            console.error("Space settings failed", reason);
            setError("設定未儲存：" + (reason instanceof Error ? reason.message : "請重試"));
        } finally {
            setBusy(false);
        }
    }

    return <section className="section settings-form">
        <fieldset disabled={busy}>
            <h3>面向</h3>
            {state.dimensions.filter(item => !item.archived).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id).map(item => <div className="goal-actions" key={item.id}>
                <span>{item.name}</span><ActionIconButton icon={ActionIcon.Edit} label="編輯" onClick={() => {
                    const value = window.prompt("面向名稱", item.name);
                    if (value?.trim()) {
                        void run(async () => {
                            const order = window.prompt("排序", String(item.position ?? item.id));
                            if (order === null) {
                                return;
                            }
                            const saved = await client.saveDimension(space.id, value, item.id, Number(order));
                            onChange({ ...state, dimensions: state.dimensions.map(old => old.id === saved.id ? saved : old) });
                        });
                    }
                }}/><ActionIconButton icon={ActionIcon.Archive} label="封存" onClick={() => run(async () => { if (window.confirm("封存此面向？既有目標關聯保留；若仍在九宮格，請先更換該格。")) { await client.archiveDimension(space.id, item.id); onChange({ ...state, dimensions: state.dimensions.map(old => old.id === item.id ? { ...old, archived: true } : old) }); } })}/>
            </div>)}
            <div className="goal-actions"><input aria-label="新增面向名稱" value={name} onChange={event => setName(event.target.value)} placeholder="新增面向"/><button disabled={!name.trim()} onClick={() => run(async () => {
                const saved = await client.saveDimension(space.id, name);
                onChange({ ...state, dimensions: [...state.dimensions, saved] });
                setName("");
            })}>新增面向</button></div>
            <h3>標籤</h3>
            {state.labels.filter(item => !item.archived).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id).map(item => <div className="goal-actions" key={item.id}><span className="goal-label" style={{ borderColor: item.color }}>{item.name}</span><ActionIconButton icon={ActionIcon.Edit} label="編輯" onClick={() => {
                const value = window.prompt("標籤名稱", item.name);
                const nextColor = value?.trim() ? window.prompt("色碼（#RRGGBB）", item.color) : null;
                if (value?.trim() && nextColor) {
                    void run(async () => {
                        const order = window.prompt("排序", String(item.position ?? item.id));
                        if (order === null) {
                            return;
                        }
                        const saved = await client.saveLabel(space.id, value, nextColor, item.id, Number(order));
                        onChange({ ...state, labels: state.labels.map(old => old.id === saved.id ? saved : old) });
                    });
                }
            }}/><ActionIconButton icon={ActionIcon.Archive} label="封存" onClick={() => run(async () => { if (window.confirm("封存此標籤？既有目標關聯保留。")) { await client.archiveLabel(space.id, item.id); onChange({ ...state, labels: state.labels.map(old => old.id === item.id ? { ...old, archived: true } : old) }); } })}/></div>)}
            <div className="goal-actions"><input aria-label="新增標籤名稱" value={labelName} onChange={event => setLabelName(event.target.value)} placeholder="新增標籤"/><input aria-label="標籤顏色" type="color" value={color} onChange={event => setColor(event.target.value)}/><button disabled={!labelName.trim()} onClick={() => run(async () => {
                const saved = await client.saveLabel(space.id, labelName, color);
                onChange({ ...state, labels: [...state.labels, saved] });
                setLabelName("");
            })}>新增標籤</button></div>
            {error && <Notice error>{error}</Notice>}
        </fieldset>
    </section>;
}
