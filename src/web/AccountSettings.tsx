import { useState } from "react";
import { HTTPClient } from "./HTTPClient.ts";
import { Notice } from "./Fields.tsx";

export function AccountSettings({ client, onLogout }: { client: HTTPClient; onLogout: () => void }) {
    const [current, setCurrent] = useState("");
    const [password, setPassword] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);

    async function save() {
        setBusy(true);
        setNotice("");
        try {
            await client.changePassword(current, password);
            setCurrent("");
            setPassword("");
            setError(false);
            setNotice("密碼已更新");
        } catch (reason) {
            console.error("Password update failed", reason);
            setError(true);
            setNotice("密碼未更新，請確認原密碼及新密碼長度。");
        } finally {
            setBusy(false);
        }
    }

    return <section className="section settings-form">
        <h3>修改密碼</h3>
        <form className="stack" onSubmit={event => { event.preventDefault(); void save(); }}>
            <label className="field">原密碼<input type="password" autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} required/></label>
            <label className="field">新密碼<input type="password" autoComplete="new-password" minLength={12} value={password} onChange={event => setPassword(event.target.value)} required/></label>
            <button className="primary" disabled={busy}>更新密碼</button>
        </form>
        {notice && <Notice error={error}>{notice}</Notice>}
        <div className="account-actions"><button type="button" className="plain" disabled={busy} onClick={onLogout}>登出</button></div>
    </section>;
}
