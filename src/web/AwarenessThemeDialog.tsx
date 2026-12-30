import { useState } from "react";
import type { AwarenessTheme } from "../shared/AwarenessContracts.ts";
import { Notice } from "./Fields.tsx";
import { HTTPError } from "./HTTPClient.ts";
import { Modal } from "./Modal.tsx";
import type { Awareness } from "./useAwareness.ts";

type ThemeRow = { key: number; id: number | null; name: string };

export function AwarenessThemeDialog({ awareness, themes, onClose }: { awareness: Awareness; themes: AwarenessTheme[]; onClose: () => void }) {
    const [rows, setRows] = useState<ThemeRow[]>(() => themes.filter(theme => !theme.archived).map(({ id, name }) => ({ key: id, id, name })));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const names = rows.map(row => row.name.trim());
    const valid = names.every(Boolean) && new Set(names).size === names.length;

    async function save() {
        setBusy(true);
        setError("");

        try {
            await awareness.saveThemes({ expected: themes, themes: rows.map(({ id, name }) => ({ id, name: name.trim() })) });
            onClose();
        } catch (reason) {
            console.error("Awareness themes save failed", reason);
            setError(HTTPError.isConflict(reason) ? "種子已在別處修改，請關閉後重新整理頁面再改。" : "種子未儲存，請重試。");
            setBusy(false);
        }
    }

    return <Modal title="種子設定" onClose={onClose}>
        <fieldset disabled={busy}>
            <p className="muted">種子是你想練習的品質。移除後，過去的記錄仍會顯示原本的名稱。</p>
            <ul className="awareness-themes">{rows.map((row, index) => <li key={row.key}>
                <input aria-label={"種子 " + (index + 1)} maxLength={40} value={row.name} onChange={event => setRows(previous => previous.map(item => item.key === row.key ? { ...item, name: event.target.value } : item))}/>
                <button type="button" className="plain" aria-label={"移除 " + row.name} onClick={() => setRows(previous => previous.filter(item => item.key !== row.key))}>移除</button>
            </li>)}</ul>
            <button type="button" onClick={() => setRows(previous => [...previous, { key: Math.min(0, ...previous.map(item => item.key)) - 1, id: null, name: "" }])}>＋ 新增種子</button>
            {!valid && <p className="muted">每個種子都需要名稱，且名稱不能重複。</p>}
            {error && <Notice error>{error}</Notice>}
            <div className="planning-actions"><button type="button" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!valid} onClick={save}>儲存</button></div>
        </fieldset>
    </Modal>;
}
