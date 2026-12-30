import { useEffect, useState } from "react";
import { DEFAULT_ACCESS_DAYS, AccessScope, AccessScopeRequirements, accessScopeLabels, PersonalScope, PersonalScopeRequirements, personalScopeLabels, type AccessTokenInfo } from "../shared/AccessContracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";
import { PermissionGroup, PermissionSelection } from "./PermissionGroup.tsx";

const spaceOptions = PermissionSelection.options<AccessScope>(accessScopeLabels);
const personalOptions = PermissionSelection.options<PersonalScope>(personalScopeLabels);

export function AccessPanel({ client, spaces }: { client: HTTPClient; spaces: Space[] }) {
    const [tokens, setTokens] = useState<AccessTokenInfo[]>([]);
    const [name, setName] = useState("");
    const [fullAccess, setFullAccess] = useState(false);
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

    const allSelected = spaces.every(space => PermissionSelection.allSelected(spaceOptions, spaceScopes[space.id] ?? [])) && PermissionSelection.allSelected(personalOptions, personalScopes);

    function toggleAll() {
        setSpaceScopes(allSelected ? {} : Object.fromEntries(spaces.map(space => [space.id, PermissionSelection.all(spaceOptions)])));
        setPersonalScopes(allSelected ? [] : PermissionSelection.all(personalOptions));
    }

    const grants = spaces.flatMap(space => spaceScopes[space.id]?.length ? [{ spaceId: space.id, scopes: spaceScopes[space.id] }] : []);
    const valid = fullAccess || ((grants.length > 0 || personalScopes.length > 0) && grants.every(grant => AccessScopeRequirements.isValid(grant.scopes)) && PersonalScopeRequirements.isValid(personalScopes));

    function changeTokenMode(token: AccessTokenInfo, enabled: boolean) {
        if (enabled && !window.confirm("授予此憑證目前及未來所有助理讀寫權限，包含所有管理空間與個人共用資料？")) {
            return;
        }

        void run(async () => {
            const updated = await client.setFullAssistantAccess(token.id, enabled);
            setTokens(previous => previous.map(item => item.id === updated.id ? updated : item));
        });
    }

    return <section className="section">
        <h2>外部助理 MCP / API 憑證</h2>
        <label className="field">遠端 MCP URL<input readOnly value={window.location.origin + "/mcp"}/></label>
        <p className="muted">使用 Streamable HTTP，將憑證作為 Authorization: Bearer 標頭。同一憑證可授權多個空間。</p>
        <p className="muted">選擇所需的空間、個人共用權限及有效期限。憑證完整內容只在建立時顯示，可隨時撤銷。</p>
        {loading && <p role="status" className="muted">載入憑證清單…</p>}
        <fieldset disabled={busy || loading}>
            <label className="field" htmlFor="assistant-name">憑證名稱<input id="assistant-name" value={name} onChange={event => setName(event.target.value)}/></label>
            <label className="check-field" htmlFor="assistant-full-access"><input id="assistant-full-access" type="checkbox" checked={fullAccess} onChange={event => setFullAccess(event.target.checked)}/>全部助理權限（含未來新增）</label>
            <p className="muted">全權限涵蓋所有現有及未來管理空間、個人共用資料（包含六時書）與助理讀寫能力。僅授予可信任的助理；可在原憑證切換回原個別授權；直接建立全權限憑證時，取消全權限會回到未授予個別權限的狀態。</p>
            <fieldset disabled={fullAccess}>
                <div className="permission-heading">
                    <h3>空間權限</h3>
                    <button type="button" onClick={toggleAll}>{allSelected ? "取消全選所有權限" : "全選所有權限"}</button>
                </div>
                <p className="muted">全選所有權限包含目前所有空間與個人共用的讀取及寫入授權。</p>
                {spaces.map(space => <PermissionGroup key={space.id} name={space.name} options={spaceOptions} value={spaceScopes[space.id] ?? []}
                    onChange={value => setSpaceScopes(previous => ({ ...previous, [space.id]: value }))}/>)}
                <PermissionGroup name="個人共用權限" options={personalOptions} value={personalScopes} onChange={setPersonalScopes}/>
                <p className="muted">預設不授權。統一時間表、每日 PDCA 及六時書寫入各需對應讀取權限；空間內寫入仍需該空間的對應權限。「調整下一次檢查時刻」與「安排每日 P 時間表」是獨立寫入授權，皆需要每日核心安排權限。「修改既有正式目標」與「新增目標標籤」皆需要正式規劃權限。「新增及修改執行記錄」需要執行記錄讀取權限。週期回顧需正式規劃與執行記錄，自訂欄位需正式規劃。</p>
            </fieldset>
            <label className="check-field"><input type="checkbox" checked={unlimited} onChange={event => setUnlimited(event.target.checked)}/>永久有效（直到撤銷）</label>
            <label className="field">有效天數（1–90）<input type="number" min={1} max={90} disabled={unlimited} value={validDays} onChange={event => setValidDays(Number(event.target.value))}/></label>
            <button className="primary" disabled={!name.trim() || !valid || (!unlimited && (!Number.isInteger(validDays) || validDays < 1 || validDays > 90))} onClick={() => run(async () => {
                const token = await client.createAccessToken({ name, fullAccess, grants: fullAccess ? [] : grants, personalScopes: fullAccess ? [] : personalScopes, validDays: unlimited ? null : validDays });
                const { token: secret, ...info } = token;
                setIssued(secret);
                setTokens(previous => [info, ...previous]);
                setName("");
                setFullAccess(false);
                setSpaceScopes({});
                setPersonalScopes([]);
                setUnlimited(false);
                setValidDays(DEFAULT_ACCESS_DAYS);
            })}>建立憑證</button>
            {issued && <div className="planning-editor"><label className="field" htmlFor="assistant-token">請保存這次產生的憑證<input id="assistant-token" readOnly value={issued}/></label><button onClick={() => setIssued("")}>隱藏憑證</button></div>}
            {tokens.map(token => <div className="goal-card" key={token.id}><strong>{token.name}</strong>{token.fullAccess && <p>全部助理權限 · 自動涵蓋未來新增能力及空間</p>}{!token.fullAccess && token.grants.map(grant => <p key={grant.spaceId}>{spaces.find(space => space.id === grant.spaceId)?.name} · {grant.scopes.map(scope => accessScopeLabels[scope]).join("、")}</p>)}{!token.fullAccess && token.personalScopes.length > 0 && <p>個人共用 · {token.personalScopes.map(scope => personalScopeLabels[scope]).join("、")}</p>}<p className="muted">到期：{token.expiresAt ?? "永久有效"} {token.revokedAt ? "已撤銷" : ""}</p>{!token.revokedAt && (token.expiresAt === null || Date.parse(token.expiresAt) > Date.now()) && <label className="check-field"><input type="checkbox" checked={token.fullAccess} onChange={event => changeTokenMode(token, event.target.checked)}/>全部助理權限（含未來新增）</label>}{!token.revokedAt && <button onClick={() => run(async () => {
                const updated = await client.revokeAccessToken(token.id);
                setTokens(previous => previous.map(item => item.id === updated.id ? updated : item));
            })}>撤銷</button>}</div>)}
            {error && <Notice error>{error}</Notice>}
        </fieldset>
    </section>;
}
