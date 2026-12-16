import { useEffect, useState } from "react";
import { AccessScope, AccessScopeRequirements, accessScopeLabels, type AccessTokenInfo } from "../shared/AccessContracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function AccessPanel({ client, spaces }: { client: HTTPClient; spaces: Space[] }) {
    const [tokens, setTokens] = useState<AccessTokenInfo[]>([]);
    const [name, setName] = useState("");
    const [spaceId, setSpaceId] = useState("");
    const [scopes, setScopes] = useState<AccessScope[]>([AccessScope.Planning, AccessScope.Execution, AccessScope.Focus]);
    const [validDays, setValidDays] = useState(30);
    const [issued, setIssued] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        setLoading(true);
        client.listAccessTokens().then(value => {
            if (active) {
                setTokens(value);
            }
        }).catch(reason => {
            console.error("Access token list failed", reason);
            if (active) {
                setError("憑證清單讀取失敗");
            }
        }).finally(() => {
            if (active) {
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [client]);

    async function run(operation: () => Promise<void>) {
        setBusy(true);
        setError("");
        try {
            await operation();
        } catch (reason) {
            console.error("Access token operation failed", reason);
            setError("憑證操作未完成");
        } finally {
            setBusy(false);
        }
    }

    return <section className="section">
        <h2>外部助理 MCP / API 憑證</h2>
        <label className="field">遠端 MCP URL<input readOnly value={window.location.origin + "/mcp"}/></label>
        <p className="muted">使用 Streamable HTTP，將憑證作為 Authorization: Bearer 標頭。空間由憑證決定。</p>
        <p className="muted">選擇單一空間、必要權限及有效期限。憑證完整內容只在建立時顯示，可隨時撤銷。</p>
        {loading && <p role="status" className="muted">載入憑證清單…</p>}
        <fieldset disabled={busy || loading}>
            <label className="field" htmlFor="assistant-name">憑證名稱<input id="assistant-name" value={name} onChange={event => setName(event.target.value)}/></label>
            <label className="field" htmlFor="assistant-space">授權空間<select id="assistant-space" value={spaceId} onChange={event => setSpaceId(event.target.value)}><option value="">選擇空間</option>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
            {Object.entries(accessScopeLabels).map(([id, label]) => <label key={id} className="check-field"><input type="checkbox" checked={scopes.includes(Number(id) as AccessScope)} onChange={event => setScopes(previous => event.target.checked ? [...previous, Number(id) as AccessScope] : previous.filter(scope => scope !== Number(id)))}/>{label}</label>)}
            <p className="muted">預設為唯讀。「調整下一次檢查時刻」與「安排每日 P 時間表」是獨立寫入授權，皆需要每日核心安排權限。「修改既有正式目標」另需正式規劃權限。週期回顧需正式規劃與執行記錄，自訂欄位需正式規劃。</p>
            <label className="field">有效天數（1–90）<input type="number" min={1} max={90} value={validDays} onChange={event => setValidDays(Number(event.target.value))}/></label>
            <button className="primary" disabled={!name.trim() || !spaceId || !scopes.length || !AccessScopeRequirements.isValid(scopes)} onClick={() => run(async () => {
                const token = await client.createAccessToken({ name, spaceId: Number(spaceId), scopes, validDays });
                const { token: secret, ...info } = token;
                setIssued(secret);
                setTokens(previous => [info, ...previous]);
                setName("");
            })}>建立憑證</button>
            {issued && <div className="planning-editor"><label className="field" htmlFor="assistant-token">請保存這次產生的憑證<input id="assistant-token" readOnly value={issued}/></label><button onClick={() => setIssued("")}>隱藏憑證</button></div>}
            {tokens.map(token => <div className="goal-card" key={token.id}><strong>{token.name}</strong><p>{spaces.find(space => space.id === token.spaceId)?.name} · {token.scopes.map(scope => accessScopeLabels[scope]).join("、")}</p><p className="muted">到期：{token.expiresAt} {token.revokedAt ? "已撤銷" : ""}</p>{!token.revokedAt && <button onClick={() => run(async () => {
                const updated = await client.revokeAccessToken(token.id);
                setTokens(previous => previous.map(item => item.id === updated.id ? updated : item));
            })}>撤銷</button>}</div>)}
            {error && <Notice error>{error}</Notice>}
        </fieldset>
    </section>;
}
