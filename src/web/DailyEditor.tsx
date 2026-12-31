import { CompassLayout } from "../domain/CompassLayout.ts";
import { SearchableSelect } from "./SearchableMultiSelect.tsx";
import { GoalOptions } from "./GoalOptions.ts";
import type { PersonalDailyValue, SpaceDailyValue } from "../shared/PersonalDailyContracts.ts";
import { TimeBlockSources } from "./TimeBlockSources.ts";
import { ContinuationPanel } from "./ContinuationPanel.tsx";
import { AwarenessPanel } from "./AwarenessPanels.tsx";
import { DailyComparisonPanel } from "./DailyComparisonPanel.tsx";
import { useEffect, useState, type ReactNode } from "react";
import { Phase, phaseLabels, type Compass } from "../shared/Contracts.ts";
import { ExpandableTextField, TextField, Notice } from "./Fields.tsx";
import type { GoalSnapshot, Space } from "../shared/PlanningContracts.ts";
import { FoldedSection } from "./FoldedSection.tsx";
import { FocusPanel } from "./FocusPanel.tsx";
import { DailyTimePlan } from "./DailyTimePlan.tsx";
import { Modal } from "./Modal.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassExecution, DailyExecutionList, UnassignedExecutions, useDailyExecutions } from "./CompassExecution.tsx";

export function DailyEditor({ client, spaces, spaceId, date, executionRevision, onExecutionsChanged, onOpenAwareness, value, spaceValue, compasses, allCompasses, spaceControl, onChange, onSpaceChange }: {
    client: HTTPClient; spaces: Space[]; spaceId: number; date: string; executionRevision: number; onExecutionsChanged: () => void; onOpenAwareness: (panel: AwarenessPanel) => void;
    value: PersonalDailyValue; spaceValue: SpaceDailyValue; compasses: Compass[]; allCompasses: Map<number, Compass[]>;
    spaceControl: ReactNode; onChange: (value: PersonalDailyValue) => void; onSpaceChange: (value: SpaceDailyValue) => void;
}) {
    const executions = useDailyExecutions(client, spaces, date, executionRevision);
    const data = executions.data.get(spaceId);
    const [planRevision, setPlanRevision] = useState(0);
    const [focusSelectionRevision, setFocusSelectionRevision] = useState(0);
    const [choosing, setChoosing] = useState(false);
    const [coreId, setCoreId] = useState<number>();
    const [coreError, setCoreError] = useState("");
    const [coreBusy, setCoreBusy] = useState(false);
    const [compassIds, setCompassIds] = useState<Record<number, number>>({});

    const compassId = compassIds[spaceId] ?? compasses[0]?.id;
    const compass = compasses.find(item => item.id === compassId);

    // An action arranged from a note may have been ticked, renamed or removed here.
    useEffect(() => {
        if (executions.revision > 0) {
            onExecutionsChanged();
        }
    }, [executions.revision]);

    const candidates = spaces.flatMap(space => {
        const entry = executions.data.get(space.id);
        return (entry?.goals.filter(goal => entry.availableGoals.some(item => item.id === goal.id) || entry.focus?.objectiveId === goal.id) ?? []).map(goal => ({ space, goal }));
    });
    const coreOptions = candidates.filter(({ space, goal }) => executions.data.get(space.id)?.availableGoals.some(item => item.id === goal.id));

    const active = spaces.flatMap(space => {
        const focus = executions.data.get(space.id)?.focus;
        return focus ? [{ space, focus }] : [];
    });

    async function chooseCore(sourceSpaceId: number, goal: GoalSnapshot) {
        if (active.length > 1) {
            throw new Error("Resolve existing daily commitments before choosing another core");
        }

        const { focus: current } = await client.readFocus(sourceSpaceId, date);
        if (current?.objectiveId === goal.id) {
            await client.clearFocus(sourceSpaceId, date, current.id);
        } else {
            await client.saveFocus(sourceSpaceId, date, { objectiveId: goal.id, outcome: goal.title, budgetMinutes: null, checkpointAt: null, nextAction: "", reason: "" });
        }

        setFocusSelectionRevision(previous => previous + 1);
        executions.refresh();
    }

    async function selectCore() {
        const candidate = candidates.find(item => item.goal.id === coreId);
        if (!candidate) {
            return;
        }

        setCoreBusy(true);
        setCoreError("");
        try {
            await chooseCore(candidate.space.id, candidate.goal);
            setChoosing(false);
        } catch (reason) {
            console.error("Core choice failed", reason);
            setCoreError("核心目標未儲存");
        } finally {
            setCoreBusy(false);
        }
    }

    async function resolveCore(focusId: number) {
        setCoreBusy(true);
        setCoreError("");
        try {
            await client.resolvePersonalFocus(date, focusId, active.map(item => item.focus.id));
            setFocusSelectionRevision(previous => previous + 1);
            executions.refresh();
        } catch (reason) {
            console.error("Core migration resolution failed", reason);
            setCoreError("未能整理原有核心目標");
        } finally {
            setCoreBusy(false);
        }
    }

    function update<K extends keyof PersonalDailyValue>(key: K, next: PersonalDailyValue[K]) {
        onChange({ ...value, [key]: next });
    }

    function updateReflection(itemId: number, content: string) {
        onSpaceChange({ ...spaceValue, reflections: [...spaceValue.reflections.filter(item => item.itemId !== itemId), { itemId, content }] });
    }

    if (!data || executions.data.size !== spaces.length) {
        return <>{spaceControl}<Notice error={!!executions.error}>{executions.error || "正在讀取各空間目標與安排…"}</Notice>{executions.error && <button type="button" onClick={executions.refresh}>重新讀取</button>}</>;
    }

    const sources = TimeBlockSources.collect(spaces, allCompasses, executions.data);
    const focusSpaceId = active[0]?.space.id ?? spaces[0].id;

    return <>
        <section className="section compass-section">
            <div className="section-heading"><h2>方向羅盤</h2><ContinuationPanel key={spaceId + ":" + date} client={client} spaceId={spaceId} date={date} compasses={compasses} revision={data.revision} onSaved={data.refresh}/><button className="plain core-picker" type="button" disabled={active.length > 1} onClick={() => { setCoreId(active.length === 1 ? active[0].focus.objectiveId : undefined); setChoosing(true); }}>☆ 選擇核心目標</button></div>
            {spaceControl}
            <div className="tabs" aria-label="羅盤">
                {compasses.map(item => <button type="button" key={item.id} aria-pressed={item.id === compassId} onClick={() => setCompassIds(previous => ({ ...previous, [spaceId]: item.id }))}>{item.name}</button>)}
            </div>
            {compass && <div className="compass-grid">
                {[...compass.items].sort((left, right) => left.position - right.position).map(item => <div key={item.id} className="compass-cell" data-center={CompassLayout.isCenter(item)}>
                    <ExpandableTextField id={"reflection-" + item.id} label={item.label} value={spaceValue.reflections.find(record => record.itemId === item.id)?.content ?? ""} onChange={content => updateReflection(item.id, content)}/>
                    {CompassLayout.isCenter(item) && data.bottleneck && <p className="compass-bottleneck" title={data.bottleneck.content}>瓶頸：{data.bottleneck.content}</p>}
                    <CompassExecution client={client} spaceId={spaceId} date={date} itemId={item.id} itemLabel={item.label} itemDimensionId={item.dimensionId} data={data} onCore={goal => chooseCore(spaceId, goal)}/>
                </div>)}
            </div>}
            {compass?.inactiveItems.filter(item => spaceValue.reflections.some(record => record.itemId === item.id && record.content) || data.links.some(link => link.itemId === item.id) || data.records.some(record => record.compassItemIds.includes(item.id))).map(item => <details key={item.id} className="planning-editor"><summary>其他面向 · {item.label}</summary>
                <ExpandableTextField id={"reflection-" + item.id} label={item.label} value={spaceValue.reflections.find(record => record.itemId === item.id)?.content ?? ""} onChange={content => updateReflection(item.id, content)}/>
                <CompassExecution client={client} spaceId={spaceId} date={date} itemId={item.id} itemLabel={item.label} itemDimensionId={item.dimensionId} data={data} onCore={goal => chooseCore(spaceId, goal)}/>
            </details>)}
            <details className="planning-editor">
                <summary>此空間的目標與筆記</summary>
                <TextField id="space-goal" label="空間目標" value={spaceValue.goal} onChange={goal => onSpaceChange({ ...spaceValue, goal })}/>
                <TextField id="space-journal" label="空間自由筆記" value={spaceValue.journal} onChange={journal => onSpaceChange({ ...spaceValue, journal })}/>
            </details>
        </section>
        {choosing && <Modal title="選擇今日核心目標" onClose={() => {
            if (!coreBusy) {
                setChoosing(false);
            }
        }}>
            <fieldset disabled={coreBusy}>
                {spaces.map(space => {
                    const bottleneck = executions.data.get(space.id)?.bottleneck;
                    return bottleneck && <p className="core-bottleneck" key={space.id}><span className="muted">{space.name}的瓶頸</span>{bottleneck.content}</p>;
                })}
                <SearchableSelect label="正式目標" options={coreOptions.map(({ space, goal }) => ({ value: goal.id, label: space.name + " · " + GoalOptions.label(goal, executions.data.get(space.id)?.labels) }))}
                    selectedOptions={candidates.map(({ space, goal }) => ({ value: goal.id, label: space.name + " · " + GoalOptions.label(goal, executions.data.get(space.id)?.labels) }))}
                    value={coreId} onChange={setCoreId} disabled={coreBusy} placeholder="搜尋各空間目標…"/>
            {coreError && <Notice error>{coreError}</Notice>}
            <div className="planning-actions"><button type="button" onClick={() => setChoosing(false)}>取消</button><button type="button" className="primary" disabled={!coreId} onClick={selectCore}>{coreId !== undefined && active.some(item => item.focus.objectiveId === coreId) ? "取消核心目標" : "設為核心目標"}</button></div></fieldset>
        </Modal>}
        {active.length > 1 ? <section className="section">
            <h2>★ 今日核心目標</h2>
            <Notice error>今日有多個核心目標，請選擇一個作為今日核心。</Notice>
            {active.map(({ space, focus }) => <article className="goal-card" key={focus.id}><strong>{space.name} · {focus.outcome}</strong><button type="button" disabled={coreBusy} onClick={() => resolveCore(focus.id)}>保留此核心目標</button></article>)}
            {coreError && <Notice error>{coreError}</Notice>}
        </section> : <FocusPanel key={focusSpaceId + ":" + date + ":" + focusSelectionRevision} client={client} spaceId={focusSpaceId} date={date} bottleneck={executions.data.get(focusSpaceId)?.bottleneck} executionRevision={executions.revision} onExecutionChanged={executions.refresh}/>}
        <FoldedSection title="今日目標與自由筆記" filled={!!(value.goal.trim() || value.journal.trim())}>
            <TextField id="goal" label="今日目標" value={value.goal} onChange={text => update("goal", text)}/>
            <TextField id="journal" label="自由筆記" value={value.journal} onChange={text => update("journal", text)} rows={5}/>
        </FoldedSection>
        <FoldedSection title="其他今日安排與記錄" filled={!!executions.error || [...executions.data.values()].some(entry => UnassignedExecutions.hasAny(entry))}>
            {spaces.map(space => <DailyExecutionList key={space.id} client={client} spaceId={space.id} spaceName={space.name} date={date} data={executions.data.get(space.id)!} onCore={goal => chooseCore(space.id, goal)}/>)}
        </FoldedSection>
        <section className="section">
            <h2>每日 PDCA</h2>
            <DailyTimePlan key={date} client={client} spaces={spaces} date={date} sources={sources} onPlanChanged={() => setPlanRevision(previous => previous + 1)} notes={value.pdca.find(item => item.phase === Phase.Plan)?.content ?? ""} onNotes={content => update("pdca", value.pdca.map(item => item.phase === Phase.Plan ? { ...item, content } : item))}/>
            <DailyComparisonPanel key={date} client={client} date={date} revision={executions.revision + planRevision} notes={value.pdca.find(item => item.phase === Phase.Do)?.content ?? ""} onNotes={content => update("pdca", value.pdca.map(item => item.phase === Phase.Do ? { ...item, content } : item))}/>
            <div className="pdca-grid pdca-reflection-grid">
                {value.pdca.filter(item => item.phase !== Phase.Plan && item.phase !== Phase.Do).map(item => <TextField key={item.phase} id={"pdca-" + item.phase} label={phaseLabels[item.phase]} placeholder={item.phase === Phase.Check ? "今天卡在哪裡？" : undefined} value={item.content} onChange={content => update("pdca", value.pdca.map(record => record.phase === item.phase ? { ...record, content } : record))}/>)}
            </div>
            <div className="awareness-openers">
                <button type="button" onClick={() => onOpenAwareness(AwarenessPanel.Book)}>六時書</button>
                <button type="button" onClick={() => onOpenAwareness(AwarenessPanel.Review)}>從六時書決定</button>
            </div>
        </section>
        <section className="section">
            <h2>成功日記</h2>
            <TextField id="success" label="值得肯定的事情" value={value.success} onChange={text => update("success", text)}/>
        </section>
    </>;
}
