import { useEffect, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";
import type { Compass, DailyEntry } from "../shared/Contracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassMark, Notice } from "./Fields.tsx";
import { DailyEditor } from "./DailyEditor.tsx";
import { PlanningBoard } from "./PlanningBoard.tsx";
import { SettingsPage } from "./SettingsPage.tsx";
import { DailyStatus } from "./StatusIcons.tsx";
import { SettingsIcon } from "./SettingsIcon.tsx";
import { ReviewPanel } from "./ReviewPanel.tsx";
import { FocusPanel } from "./FocusPanel.tsx";

enum Page { Today = 1, Settings = 2, History = 3, Planning = 5, Review = 6 }

const pageLabels = { [Page.Today]: "今日", [Page.Planning]: "目標規劃", [Page.History]: "歷史紀錄", [Page.Review]: "週期回顧", [Page.Settings]: "設定" };
const primaryPages = [Page.Today, Page.Planning, Page.Review, Page.History];

function today() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function Workspace({ client, onLogout }: { client: HTTPClient; onLogout: () => void }) {
    const [spaces, setSpaces] = useState<Space[]>([]);
    const [spaceId, setSpaceId] = useState<number>();
    const [page, setPage] = useState(Page.Today);
    const [date, setDate] = useState(today);
    const [compasses, setCompasses] = useState<Compass[]>([]);
    const [entry, setEntry] = useState<DailyEntry>();
    const [history, setHistory] = useState<{ id: number; date: string }[]>([]);
    const [dirty, setDirty] = useState(false);
    const [planningDirty, setPlanningDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState(false);
    const [reload, setReload] = useState(0);
    const [executionRevision, setExecutionRevision] = useState(0);

    useEffect(() => {
        client.listSpaces().then(items => {
            setSpaces(items);
            setSpaceId(items[0]?.id);
        }).catch(reason => {
            console.error("Workspace spaces failed", reason);
            setError(true);
            setNotice("無法讀取空間");
            setLoading(false);
        });
    }, [client]);

    useEffect(() => {
        if (spaceId === undefined) {
            return;
        }

        let active = true;
        setLoading(true);
        setEntry(undefined);
        setNotice("");

        Promise.all([client.listCompasses(spaceId), client.readDaily(spaceId, date)]).then(([items, value]) => {
            if (active) {
                setCompasses(items);
                setEntry(value);
                setDirty(false);
                setLoading(false);
            }
        }).catch(() => {
            if (active) {
                setError(true);
                setNotice("無法讀取工作台，請確認登入狀態後重試。");
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [client, date, reload, spaceId]);

    useEffect(() => {
        const prevent = (event: BeforeUnloadEvent) => {
            if (dirty) {
                event.preventDefault();
                event.returnValue = "";
            }
        };
        window.addEventListener("beforeunload", prevent);
        return () => window.removeEventListener("beforeunload", prevent);
    }, [dirty]);

    function canLeave() {
        return !(dirty || planningDirty) || window.confirm("目前有尚未儲存的變更，確定離開？");
    }

    async function navigate(next: Page) {
        if (busy || next === page || !canLeave()) {
            return;
        }
        if (dirty) {
            setDirty(false);
            setReload(value => value + 1);
        }
        setPage(next);
        setNotice("");
        if (next !== Page.History || spaceId === undefined) {
            return;
        }

        try {
            const year = date.slice(0, 4);
            setHistory(await client.listDaily(spaceId, year + "-01-01", Number(year) + 1 + "-01-01"));
        } catch (error) {
            console.error("History request failed");
            setError(true);
            setNotice("無法讀取歷史紀錄。");
        }
    }

    function changeDate(next: string) {
        if (busy || !next || !canLeave()) {
            return;
        }
        setDate(next);
        setPage(Page.Today);
        setDirty(false);
    }

    async function save() {
        if (!entry || spaceId === undefined) {
            return;
        }
        setBusy(true);
        setNotice("");

        try {
            setEntry(await client.saveDaily(spaceId, date, entry));
            setDirty(false);
            setError(false);
            setNotice("今日紀錄已儲存");
        } catch (error) {
            console.error("Daily save failed");
            setError(true);
            setNotice("儲存失敗。你的輸入仍保留，請重試。");
        } finally {
            setBusy(false);
        }
    }

    async function logout() {
        if (busy || !canLeave()) {
            return;
        }
        try {
            await client.signOut();
            onLogout();
        } catch (error) {
            console.error("Logout failed");
            setError(true);
            setNotice("登出失敗，請重試。");
        }
    }

    function selectSpace(next: number) {
        if (busy || !canLeave()) {
            return;
        }

        setEntry(undefined);
        setCompasses([]);
        setHistory([]);
        setDirty(false);
        setSpaceId(next);
        if (page === Page.History) {
            setPage(Page.Today);
        }
    }

    const selectedSpace = spaces.find(space => space.id === spaceId);

    return <>
        <header className="topbar"><div className="topbar-inner">
            <div className="brand"><CompassMark/> Compass Daily OS</div>
            <label className="theme-picker">空間 <select aria-label="管理空間" value={spaceId ?? ""} onChange={event => selectSpace(Number(event.target.value))}>{spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>
            <nav className="primary-nav" aria-label="主選單">{primaryPages.map(item =>
                <button key={item} aria-current={item === page ? "page" : undefined} onClick={() => navigate(item)}>{pageLabels[item]}</button>)}</nav>
            <button type="button" className="settings-trigger" aria-label="設定" title="設定" aria-current={page === Page.Settings ? "page" : undefined} onClick={() => navigate(Page.Settings)}><SettingsIcon/></button>
        </div></header>
        <main className="workspace">
            <div className="page-heading">
                <div><p className="workspace-eyebrow">{selectedSpace?.name ?? "Compass"} · 工作空間</p><h1>{page === Page.Today ? "今日工作台" : pageLabels[page]}</h1><p className="muted">記錄思考，整理方向，持續改善。</p></div>
                {page === Page.Today && <div className="day-actions"><label className="field date-field">日期<input id="entry-date" type="date" value={date} onChange={event => changeDate(event.target.value)}/></label>{entry && <button type="button" className="primary" disabled={busy || !dirty} onClick={save}>{busy ? "儲存中…" : "儲存"}</button>}</div>}
            </div>
            {notice && <Notice error={error}>{notice}</Notice>}
            {loading && <Notice>正在讀取工作台…</Notice>}
            {!loading && page === Page.Today && entry && <DailyStatus value={entry} disabled={busy} onChange={value => { setEntry({ ...entry, ...value }); setDirty(true); setNotice(""); }}/>}
            {page === Page.Today && selectedSpace && <FocusPanel key={selectedSpace.id} client={client} spaceId={selectedSpace.id} date={date} executionRevision={executionRevision} onExecutionChanged={() => setExecutionRevision(value => value + 1)}/>}
            {!loading && page === Page.Today && entry && spaceId !== undefined && <form onSubmit={event => { event.preventDefault(); void save(); }}>
                <fieldset disabled={busy}>
                    <DailyEditor client={client} spaceId={spaceId} executionRevision={executionRevision} value={entry} compasses={compasses} onChange={value => { setEntry(value); setDirty(true); setNotice(""); }}/>
                </fieldset>
                <div className="savebar"><span className="muted">{dirty ? "有未儲存的變更" : entry.id ? "已儲存" : "尚未建立今日紀錄"}</span><button className="primary" id="save-daily" disabled={busy}>{busy ? "儲存中…" : "儲存今日紀錄"}</button></div>
            </form>}
            {!loading && page === Page.Today && !entry && <button onClick={() => setReload(value => value + 1)}>重新讀取</button>}
            {page === Page.Planning && selectedSpace && <PlanningBoard key={selectedSpace.id} client={client} space={selectedSpace} date={date} onDirtyChange={setPlanningDirty}/>}
            {page === Page.Settings && selectedSpace && !loading && <SettingsPage key={selectedSpace.id} client={client} spaces={spaces} space={selectedSpace} compasses={compasses} onCreated={space => { setSpaces(previous => [...previous, space]); selectSpace(space.id); }} onCompassSaved={value => setCompasses(items => items.map(item => item.id === value.id ? value : item))} onLogout={logout}/>}
            {page === Page.Review && spaceId !== undefined && <ReviewPanel key={spaceId} client={client} spaceId={spaceId} initialDate={date}/>}
            {page === Page.History && <section className="section"><h2>{date.slice(0, 4)} 年紀錄</h2>
                <label className="field compact">選擇日期<input type="date" value={date} onChange={event => changeDate(event.target.value)}/></label>
                {history.length ? <ul className="history-list">{history.map(item => <li key={item.id}><button onClick={() => changeDate(item.date)}>{item.date}</button></li>)}</ul> : <p className="muted">還沒有紀錄。從今日工作台開始。</p>}
            </section>}
        </main>
    </>;
}
