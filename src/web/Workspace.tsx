import { useCallback, useEffect, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";
import type { Compass } from "../shared/Contracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassMark, Notice } from "./Fields.tsx";
import { PlanningBoard } from "./PlanningBoard.tsx";
import { SettingsPage } from "./SettingsPage.tsx";
import { SettingsIcon } from "./SettingsIcon.tsx";
import { ReviewPanel } from "./ReviewPanel.tsx";
import { SpaceSectionBar } from "./SpaceSectionBar.tsx";
import { TodayWorkspace } from "./TodayWorkspace.tsx";
import { AwarenessCapture } from "./AwarenessCapture.tsx";
import { Modal } from "./Modal.tsx";
import { LocalClock } from "./LocalClock.ts";
import { useDayRollover } from "./useDayRollover.ts";

enum Page { Today = 1, Settings = 2, History = 3, Planning = 5, Review = 6 }

const pageLabels = { [Page.Today]: "今日", [Page.Planning]: "目標規劃", [Page.History]: "歷史紀錄", [Page.Review]: "週期回顧", [Page.Settings]: "設定" };
const primaryPages = [Page.Today, Page.Planning, Page.Review, Page.History];

function SpaceSettingsDialog({ client, spaces, space, onRenamed, onClose }: {
    client: HTTPClient; spaces: Space[]; space: Space; onRenamed: (space: Space) => void; onClose: () => void;
}) {
    const [compasses, setCompasses] = useState<Compass[]>();
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        client.listCompasses(space.id).then(items => {
            if (active) {
                setCompasses(items);
            }
        }).catch(reason => {
            console.error("Space settings load failed", reason);
            if (active) {
                setError("無法讀取空間設定");
            }
        });

        return () => { active = false; };
    }, [client, space.id]);

    return <Modal title={space.name + " · 空間設定"} wide onClose={onClose}>
        {error && <Notice error>{error}</Notice>}
        {!compasses && !error && <Notice>正在讀取空間設定…</Notice>}
        {compasses && <SettingsPage client={client} spaces={spaces} space={space} compasses={compasses} local onRenamed={onRenamed}
            onCompassSaved={value => setCompasses(items => items?.map(item => item.id === value.id ? value : item))}/>}
    </Modal>;
}

export function Workspace({ client, onLogout }: { client: HTTPClient; onLogout: () => void }) {
    const [spaces, setSpaces] = useState<Space[]>([]);
    const [selections, setSelections] = useState<Partial<Record<Page, number>>>({});
    const [page, setPage] = useState(Page.Today);
    const [date, setDate] = useState(() => LocalClock.today());
    const [history, setHistory] = useState<{ date: string }[]>([]);
    const [dirty, setDirty] = useState(false);
    const [planningDirty, setPlanningDirty] = useState(false);
    const [reviewDirty, setReviewDirty] = useState(false);
    const [personalReview, setPersonalReview] = useState(true);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState("");
    const [settingsSpaceId, setSettingsSpaceId] = useState<number>();
    const [settingsRevision, setSettingsRevision] = useState(0);
    const [awarenessRevision, setAwarenessRevision] = useState(0);
    const [capturing, setCapturing] = useState(false);
    const refreshAwareness = useCallback(() => setAwarenessRevision(previous => previous + 1), []);

    useDayRollover({ date, editing: busy || dirty || planningDirty || reviewDirty || capturing, onResume: refreshAwareness, onNewDay: setDate });

    const spaceId = selections[page] ?? selections[Page.Today] ?? spaces[0]?.id;
    const selectedSpace = spaces.find(space => space.id === spaceId);
    const settingsSpace = spaces.find(space => space.id === settingsSpaceId);

    useEffect(() => {
        let active = true;
        client.listSpaces().then(items => {
            if (active) {
                setSpaces(items);
                setLoading(false);
            }
        }).catch(reason => {
            console.error("Workspace spaces failed", reason);
            if (active) {
                setNotice("無法讀取空間");
                setLoading(false);
            }
        });

        return () => { active = false; };
    }, [client]);

    useEffect(() => {
        if (page !== Page.History) {
            return;
        }

        let active = true;
        const year = date.slice(0, 4);
        client.listPersonalDays(year + "-01-01", Number(year) + 1 + "-01-01").then(items => {
            if (active) {
                setHistory(items);
            }
        }).catch(reason => {
            console.error("History request failed", reason);
            if (active) {
                setNotice("無法讀取歷史紀錄");
            }
        });

        return () => { active = false; };
    }, [client, page, date]);

    useEffect(() => {
        const prevent = (event: BeforeUnloadEvent) => {
            if (dirty || planningDirty || reviewDirty) {
                event.preventDefault();
                event.returnValue = "";
            }
        };
        window.addEventListener("beforeunload", prevent);

        return () => window.removeEventListener("beforeunload", prevent);
    }, [dirty, planningDirty, reviewDirty]);

    function canLeave() {
        if (planningDirty) {
            window.alert("請先完成或取消目標編輯，並等候草稿自動儲存。");
            return false;
        }

        return !(dirty || reviewDirty) || window.confirm("目前有尚未儲存的變更，確定離開？");
    }

    function navigate(next: Page) {
        if (busy || next === page || !canLeave()) {
            return;
        }

        setSelections(previous => ({ ...previous, [page]: previous[page] ?? spaceId, [next]: previous[next] ?? spaceId }));
        setDirty(false);
        setReviewDirty(false);
        setPage(next);
        setNotice("");
    }

    function changeDate(next: string) {
        if (busy || !next || (page === Page.Today && next === date) || !canLeave()) {
            return;
        }

        setDate(next);
        setPage(Page.Today);
        setDirty(false);
        setReviewDirty(false);
    }

    function selectSpace(next: number) {
        if (busy || next === spaceId || (page !== Page.Today && !canLeave())) {
            return;
        }

        setSelections(previous => ({ ...previous, [page]: next }));
        setReviewDirty(false);
    }

    async function logout() {
        if (busy || !canLeave()) {
            return;
        }

        try {
            await client.signOut();
            onLogout();
        } catch (reason) {
            console.error("Logout failed", reason);
            setNotice("登出失敗，請重試。");
        }
    }

    function renameSpace(space: Space) {
        setSpaces(previous => previous.map(item => item.id === space.id ? space : item));
    }

    function closeSpaceSettings() {
        setSettingsSpaceId(undefined);
        setSettingsRevision(previous => previous + 1);
    }

    const spaceControl = selectedSpace && <SpaceSectionBar spaces={spaces} selectedId={selectedSpace.id} onSelect={selectSpace} onSettings={() => setSettingsSpaceId(selectedSpace.id)} disabled={busy || planningDirty}/>;

    return <>
        <header className="topbar"><div className="topbar-inner">
            <div className="brand"><CompassMark/> Compass Daily OS</div>
            <nav className="primary-nav" aria-label="主選單">{primaryPages.map(item =>
                <button key={item} aria-current={item === page ? "page" : undefined} onClick={() => navigate(item)}>{pageLabels[item]}</button>)}</nav>
            <button type="button" className="settings-trigger" aria-label="設定" title="全站設定" aria-current={page === Page.Settings ? "page" : undefined} onClick={() => navigate(Page.Settings)}><SettingsIcon/></button>
        </div></header>
        <main className="workspace">
            {notice && <Notice error>{notice}</Notice>}
            {loading && <Notice>正在讀取空間…</Notice>}
            {page !== Page.Today && <div className="page-heading"><div><p className="workspace-eyebrow">個人管理</p><h1>{pageLabels[page]}</h1><p className="muted">記錄思考，整理方向，持續改善。</p></div></div>}
            {page === Page.Today && selectedSpace && <TodayWorkspace key={date} client={client} spaces={spaces} spaceId={selectedSpace.id} date={date}
                settingsRevision={settingsRevision} awarenessRevision={awarenessRevision} onCaptured={refreshAwareness} onCaptureDraft={setCapturing} onSelectSpace={selectSpace} onSettings={() => setSettingsSpaceId(selectedSpace.id)}
                onChangeDate={changeDate} onDirtyChange={setDirty} onBusyChange={setBusy}/>}
            {page === Page.Planning && selectedSpace && <>{spaceControl}<PlanningBoard key={selectedSpace.id + ":" + settingsRevision} client={client} space={selectedSpace} date={date} onDirtyChange={setPlanningDirty}/></>}
            {page === Page.Settings && selectedSpace && <SettingsPage client={client} spaces={spaces} space={selectedSpace} compasses={[]} onCreated={space => {
                setSpaces(previous => [...previous, space]);
                setSelections(previous => ({ ...previous, [Page.Settings]: space.id }));
            }} onConfigure={setSettingsSpaceId} onLogout={logout}/>}
            {page === Page.Review && selectedSpace && <>
                <div className="tabs" aria-label="回顧範圍">
                    <button type="button" aria-pressed={personalReview} onClick={() => { if (!personalReview && canLeave()) { setReviewDirty(false); setPersonalReview(true); } }}>整體回顧</button>
                    <button type="button" aria-pressed={!personalReview} onClick={() => { if (personalReview && canLeave()) { setReviewDirty(false); setPersonalReview(false); } }}>個別空間</button>
                </div>
                {!personalReview && spaceControl}
                <ReviewPanel key={personalReview ? "personal" : selectedSpace.id} client={client} spaceId={personalReview ? null : selectedSpace.id} spaces={spaces} initialDate={date} onDirtyChange={setReviewDirty}/>
            </>}
            {page === Page.History && <section className="section"><h2>{date.slice(0, 4)} 年紀錄</h2>
                <label className="field compact">選擇日期<input type="date" value={date} onChange={event => changeDate(event.target.value)}/></label>
                {history.length ? <ul className="history-list">{history.map(item => <li key={item.date}><button onClick={() => changeDate(item.date)}>{item.date}</button></li>)}</ul> : <p className="muted">還沒有紀錄。從今日工作台開始。</p>}
            </section>}
        </main>
        <AwarenessCapture client={client} onCaptured={refreshAwareness}/>
        {settingsSpace && <SpaceSettingsDialog key={settingsSpace.id} client={client} spaces={spaces} space={settingsSpace} onRenamed={renameSpace} onClose={closeSpaceSettings}/>}
    </>;
}
