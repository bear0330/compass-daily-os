import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { HTTPClient } from "./HTTPClient.ts";
import { Login } from "./Login.tsx";
import { Workspace } from "./Workspace.tsx";
import { Notice } from "./Fields.tsx";
import "@fontsource-variable/noto-sans-tc";
import "@fontsource-variable/noto-serif-tc";
import "./style.css";
import { ThemePreference } from "./Theme.tsx";

ThemePreference.apply(ThemePreference.read());

const client = new HTTPClient();

function App() {
    const [authenticated, setAuthenticated] = useState<boolean>();
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        client.session().then(session => setAuthenticated(Boolean(session?.user))).catch(() => {
            setFailed(true);
        });
    }, []);

    if (failed) {
        return <main className="login"><Notice error>無法連線至認證服務。請確認部署設定。</Notice><button onClick={() => window.location.reload()}>重試</button></main>;
    }
    if (authenticated === undefined) {
        return <main className="login"><Notice>正在開啟工作空間…</Notice></main>;
    }
    if (!authenticated) {
        return <Login client={client} onLogin={() => setAuthenticated(true)}/>;
    }
    return <Workspace client={client} onLogout={() => setAuthenticated(false)}/>;
}

createRoot(document.getElementById("root")!).render(<App/>);
