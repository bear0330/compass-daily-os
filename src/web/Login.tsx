import { useState, type FormEvent } from "react";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassMark, Notice } from "./Fields.tsx";

export function Login({ client, onLogin }: { client: HTTPClient; onLogin: () => void }) {
    const [setup, setSetup] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [token, setToken] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError("");

        try {
            if (setup) {
                await client.setUp(email, password, token);
            } else {
                await client.signIn(email, password);
            }
            onLogin();
        } catch (error) {
            console.error("Authentication request failed", error instanceof Error ? error.name : "UnknownError");
            setError("登入或初始化失敗。請確認資料、設定與網路連線。");
        } finally {
            setBusy(false);
        }
    }

    return <main className="login">
        <div className="brand"><CompassMark/> Compass Daily OS</div>
        <h1>{setup ? "建立私人工作空間" : "回到你的工作台"}</h1>
        <p className="muted">每天記錄，逐步整理自己的方向。</p>
        <form onSubmit={submit} className="stack">
            <label className="field">電子郵件<input id="email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required/></label>
            <label className="field">密碼<input id="password" type="password" autoComplete={setup ? "new-password" : "current-password"} minLength={12} value={password} onChange={event => setPassword(event.target.value)} required/></label>
            {setup && <label className="field">一次性初始化代碼<input id="setup-token" type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} required/></label>}
            {error && <Notice error>{error}</Notice>}
            <button className="primary" id="sign-in" disabled={busy}>{busy ? "處理中…" : setup ? "建立帳號" : "登入"}</button>
            <button className="plain" type="button" onClick={() => { setSetup(!setup); setError(""); }}>{setup ? "返回登入" : "首次使用？初始化帳號"}</button>
        </form>
    </main>;
}
