import { useEffect, useState } from "react";
import type { Space } from "../shared/PlanningContracts.ts";
import { HTTPClient } from "./HTTPClient.ts";
import { usePersonalWorkday } from "./usePersonalWorkday.ts";
import { AwarenessEntry, AwarenessPanel, AwarenessPanelDialog } from "./AwarenessPanels.tsx";
import { useAwareness } from "./useAwareness.ts";
import { DailyEditor } from "./DailyEditor.tsx";
import { DailyStatus } from "./StatusIcons.tsx";
import { CombinedTextNotice, Notice } from "./Fields.tsx";
import { SpaceSectionBar } from "./SpaceSectionBar.tsx";
import { phaseLabels, type Compass } from "../shared/Contracts.ts";
import type { CombinedField } from "../domain/DailyDraftMerge.ts";
import { PersonalDailyReview, personalFieldLabels } from "./PersonalDailyReview.tsx";
import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { LocalClock } from "./LocalClock.ts";

export function TodayWorkspace({ client, spaces, spaceId, date, settingsRevision, awarenessRevision, onCaptured, onCaptureDraft, onSelectSpace, onSettings, onChangeDate, onDirtyChange, onBusyChange }: {
    client: HTTPClient; spaces: Space[]; spaceId: number; date: string; settingsRevision: number; awarenessRevision: number; onCaptured: () => void; onCaptureDraft: (hasDraft: boolean) => void;
    onSelectSpace: (id: number) => void; onSettings: () => void; onChangeDate: (date: string) => void;
    onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void;
}) {
    const workday = usePersonalWorkday(client, date, spaces, settingsRevision);
    const awareness = useAwareness(client, date, awarenessRevision);
    const [panel, setPanel] = useState<AwarenessPanel>();
    const [arrangedRevision, setArrangedRevision] = useState(0);
    const { day, compasses, dirty, busy } = workday;
    const current = day?.spaces.get(spaceId);
    const blocked = !!day?.state.conflictFields.length && !day.resolved;
    const ready = !!day && !!current && compasses.size === spaces.length && !workday.loadError;

    useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
    useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

    return <>
        <div className="page-heading">
            <div><p className="workspace-eyebrow">個人管理</p><h1>今日工作台</h1><p className="muted">記錄思考，整理方向，持續改善。</p></div>
            <AwarenessEntry client={client} awareness={awareness} date={date} onCaptured={onCaptured} onDraftChange={onCaptureDraft} onOpen={setPanel}/>
            <div className="day-actions">
                <div className="workday-navigation" role="group" aria-label="日期切換">
                    <ActionIconButton icon={ActionIcon.Previous} label="前一天" disabled={busy} onClick={() => onChangeDate(PlanningCalendar.addDays(date, -1))}/>
                    <label className="field date-field">日期<input id="entry-date" type="date" value={date} disabled={busy} onChange={event => onChangeDate(event.target.value)}/></label>
                    <ActionIconButton icon={ActionIcon.Next} label="後一天" disabled={busy} onClick={() => onChangeDate(PlanningCalendar.addDays(date, 1))}/>
                </div>
                <button type="button" disabled={busy} onClick={() => onChangeDate(LocalClock.today())}>回到今日</button>
            </div>
        </div>
        {ready && day.combined.length > 0 && <CombinedNotice fields={day.combined} spaces={spaces} compasses={compasses} onDismiss={workday.dismissCombined}/>}
        {workday.storageError && <Notice error>瀏覽器無法保留未儲存的內容，請等候儲存完成後再重新整理。</Notice>}
        {workday.loadError && <><Notice error>{workday.loadError}</Notice><button type="button" onClick={workday.reload}>重新讀取</button></>}
        {!ready && !workday.loadError && <Notice>正在讀取今日工作台…</Notice>}
        {ready && <>
            <section aria-label="個人共用"><p className="workspace-eyebrow">個人共用</p><DailyStatus value={day.value} disabled={blocked} onChange={changes => workday.update({ ...day.value, ...changes })}/></section>
            {blocked && <PersonalDailyReview key={day.state.revision} state={day.state} value={day.value} onResolve={workday.resolve}/>}
            <div className="daily-entry">
                <fieldset disabled={blocked}>
                    <DailyEditor client={client} spaces={spaces} spaceId={spaceId} date={date} executionRevision={settingsRevision + arrangedRevision} onExecutionsChanged={awareness.refresh} onOpenAwareness={setPanel}
                        value={day.value} spaceValue={current.value} compasses={compasses.get(spaceId)!} allCompasses={compasses}
                        spaceControl={<SpaceSectionBar spaces={spaces} selectedId={spaceId} onSelect={onSelectSpace} onSettings={onSettings} disabled={busy}/>}
                        onChange={workday.update} onSpaceChange={value => workday.updateSpace(spaceId, value)}/>
                </fieldset>
            </div>
        </>}
        {panel !== undefined && <AwarenessPanelDialog panel={panel} awareness={awareness} placement={{ spaces, compasses, onArranged: () => setArrangedRevision(previous => previous + 1) }} journal={ready && !blocked ? day.value.success : undefined}
            onJournal={success => day && workday.update({ ...day.value, success })} onClose={() => setPanel(undefined)}/>}
        {workday.error && !busy && <div className="daily-saving daily-save-failed" role="alert">{workday.message}<button type="button" onClick={workday.save}>重新嘗試</button></div>}
        {(busy || (dirty && !workday.error && !blocked)) && <div className="daily-saving" role="status" aria-label="正在儲存"><span className="daily-saving-spinner" aria-hidden="true"/>正在儲存…</div>}
    </>;
}

function CombinedNotice({ fields, spaces, compasses, onDismiss }: { fields: CombinedField[]; spaces: Space[]; compasses: Map<number, Compass[]>; onDismiss: () => void }) {
    function describe({ spaceId, field, itemId }: CombinedField) {
        if (spaceId === null) {
            return field === "pdca" ? phaseLabels[itemId as keyof typeof phaseLabels] : personalFieldLabels[field as keyof typeof personalFieldLabels];
        }

        const spaceName = spaces.find(space => space.id === spaceId)?.name ?? "";
        if (field !== "reflections") {
            return spaceName + " · " + (field === "goal" ? "空間目標" : "空間自由筆記");
        }

        const items = compasses.get(spaceId)?.flatMap(compass => [...compass.items, ...compass.inactiveItems]) ?? [];
        return spaceName + " · " + (items.find(item => item.id === itemId)?.label ?? "方向羅盤");
    }

    return <CombinedTextNotice names={[...new Set(fields.map(describe))]} onDismiss={onDismiss}/>;
}
