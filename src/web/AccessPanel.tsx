import { useEffect, useState } from "react";
import { DEFAULT_ACCESS_DAYS, AccessScope, AccessScopeRequirements, accessScopeLabels, PersonalScope, PersonalScopeRequirements, personalScopeLabels, type AccessTokenInfo } from "../shared/AccessContracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function AccessPanel({ client, spaces }: { client: HTTPClient; spaces: Space[] }) {
    const [tokens, setTokens] = useState<AccessTokenInfo[]>([]);
    const [name, setName] = useState("");
    const [spaceScopes, setSpaceScopes] = useState<Record<number, AccessScope[]>>({});
    const [personalScopes, setPersonalScopes] = useState<PersonalScope[]>([]);
    const [validDays, setValidDays] = useState(DEFAULT_ACCESS_DAYS);
    const [unlimited, setUnlimited] = useState(false);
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

    const grants = spaces.flatMap(space => spaceScopes[space.id]?.length ? [{ spaceId: space.id, scopes: spaceScopes[space.id] }] : []);
    const valid = (grants.length > 0 || personalScopes.length > 0) && grants.every(grant => AccessScopeRequirements.isValid(grant.scopes)) && PersonalScopeRequirements.isValid(personalScopes);

    return <section className="section">
        <h2>外部助理 MCP / API 憑證</h2>
        <label className="field">遠端 MCP URL<input readOnly value={window.location.origin + "/mcp"}/></label>
        <p className="muted">使用 Streamable HTTP，將憑證作為 Authorization: Bearer 標頭。同一憑證可授權多個空間。</p>
        <p className="muted">選擇所需的空間、個人共用權限及有效期限。憑證完整內容只在建立時顯示，可隨時撤銷。</p>
        {loading && <p role="status" className="muted">載入憑證清單…</p>}
        <fieldset disabled={busy || loading}>
            <label className="field" htmlFor="assistant-name">憑證名稱<input id="assistant-name" value={name} onChange={event => setName(event.target.value)}/></label>
            <h3>空間權限</h3>
            {spaces.map(space => <fieldset key={space.id} aria-label={space.name} className="planning-editor"><legend>{space.name}</legend>
                {Object.entries(accessScopeLabels).map(([id, label]) => <label key={id} className="check-field"><input type="checkbox" checked={(spaceScopes[space.id] ?? []).includes(Number(id) as AccessScope)} onChange={event => setSpaceScopes(previous => ({ ...previous, [space.id]: event.target.checked ? [...(previous[space.id] ?? []), Number(id) as AccessScope] : (previous[space.id] ?? []).filter(scope => scope !== Number(id)) }))}/>{label}</label>)}
            </fieldset>)}
            <fieldset aria-label="個人共用權限" className="planning-editor"><legend>個人共用權限</legend>
                {Object.entries(personalScopeLabels).map(([id, label]) => <label key={id} className="check-field"><input type="checkbox" checked={personalScopes.includes(Number(id) as PersonalScope)} onChange={event => setPersonalScopes(previous => event.target.checked ? [...previous, Number(id) as PersonalScope] : previous.filter(scope => scope !== Number(id)))}/>{label}</label>)}
            </fieldset>
            <p className="muted">預設不授權。統一時間表寫入需要讀取權限；空間內寫入仍需該空間的對應權限。「調整下一次檢查時刻」與「安排每日 P 時間表」是獨立寫入授權，皆需要每日核心安排權限。「修改既有正式目標」另需正式規劃權限。「新增及修改執行記錄」需要執行記錄讀取權限。週期回顧需正式規劃與執行記錄，自訂欄位需正式規劃。</p>
            <label className="check-field"><input type="checkbox" checked={unlimited} onChange={event => setUnlimited(event.target.checked)}/>永久有效（直到撤銷）</label>
            <label className="field">有效天數（1–90）<input type="number" min={1} max={90} disabled={unlimited} value={validDays} onChange={event => setValidDays(Number(event.target.value))}/></label>
            <button className="primary" disabled={!name.trim() || !valid || (!unlimited && (!Number.isInteger(validDays) || validDays < 1 || validDays > 90))} onClick={() => run(async () => {
                const token = await client.createAccessToken({ name, grants, personalScopes, validDays: unlimited ? null : validDays });
                const { token: secret, ...info } = token;
                setIssued(secret);
                setTokens(previous => [info, ...previous]);
                setName("");
                setSpaceScopes({});
                setPersonalScopes([]);
                setUnlimited(false);
                setValidDays(DEFAULT_ACCESS_DAYS);
            })}>建立憑證</button>
            {issued && <div className="planning-editor"><label className="field" htmlFor="assistant-token">請保存這次產生的憑證<input id="assistant-token" readOnly value={issued}/></label><button onClick={() => setIssued("")}>隱藏憑證</button></div>}
            {tokens.map(token => <div className="goal-card" key={token.id}><strong>{token.name}</strong>{token.grants.map(grant => <p key={grant.spaceId}>{spaces.find(space => space.id === grant.spaceId)?.name} · {grant.scopes.map(scope => accessScopeLabels[scope]).join("、")}</p>)}{token.personalScopes.length > 0 && <p>個人共用 · {token.personalScopes.map(scope => personalScopeLabels[scope]).join("、")}</p>}{token.legacy && <p className="muted">既有單空間憑證（權限未擴大）</p>}<p className="muted">到期：{token.expiresAt ?? "永久有效"} {token.revokedAt ? "已撤銷" : ""}</p>{!token.revokedAt && <button onClick={() => run(async () => {
                const updated = await client.revokeAccessToken(token.id);
                setTokens(previous => previous.map(item => item.id === updated.id ? updated : item));
            })}>撤銷</button>}</div>)}
            {error && <Notice error>{error}</Notice>}
        </fieldset>
    </section>;
}
