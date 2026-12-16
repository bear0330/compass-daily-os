import { ContinuationPanel } from "./ContinuationPanel.tsx";
import { DailyComparisonPanel } from "./DailyComparisonPanel.tsx";
import { useState } from "react";
import { Phase, phaseLabels, type Compass, type DailyEntry, type DailyInput } from "../shared/Contracts.ts";
import { TextField, Notice } from "./Fields.tsx";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";
import { FocusPanel } from "./FocusPanel.tsx";
import { DailyTimePlan } from "./DailyTimePlan.tsx";
import { Modal } from "./Modal.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassExecution, DailyExecutionList, useDailyExecution } from "./CompassExecution.tsx";

export function DailyEditor({ client, spaceId, executionRevision, value, compasses, onChange, onExecutionChanged }: {
    client: HTTPClient; spaceId: number; executionRevision: number;
    value: DailyEntry; compasses: Compass[]; onChange: (value: DailyEntry) => void; onExecutionChanged: () => void;
}) {
    const data = useDailyExecution(client, spaceId, value.date, executionRevision);
    const [planRevision, setPlanRevision] = useState(0);
    const [focusSelectionRevision, setFocusSelectionRevision] = useState(0);
    const [choosing, setChoosing] = useState(false);
    const [coreId, setCoreId] = useState<number>();
    const [coreError, setCoreError] = useState("");
    const [coreBusy, setCoreBusy] = useState(false);
    const [compassId, setCompassId] = useState(compasses[0]?.id);
    const compass = compasses.find(item => item.id === compassId);

    async function chooseCore(goal: GoalSnapshot) {
        const selected = data.focus;
        if (selected?.objectiveId === goal.id) {
            // Editing the daily commitment may have created a newer focus ID.
            const { focus: current } = await client.readFocus(spaceId, value.date);
            if (current && current.objectiveId !== goal.id) {
                data.refresh();
                throw new Error("The current core objective has changed");
            }

            if (current) {
                await client.clearFocus(spaceId, value.date, current.id);
            }
        } else {
            await client.saveFocus(spaceId, value.date, { objectiveId: goal.id, outcome: goal.title, budgetMinutes: null, checkpointAt: null, nextAction: "", reason: "" });
        }

        setFocusSelectionRevision(previous => previous + 1);
        data.refresh();
        onExecutionChanged();
    }

    async function selectCore() {
        const goal = data.goals.find(item => item.id === coreId);
        if (!goal) {
            return;
        }

        setCoreBusy(true);
        setCoreError("");
        try {
            await chooseCore(goal);
            setChoosing(false);
        } catch (reason) {
            console.error("Core choice failed", reason);
            setCoreError("核心目標未儲存");
        } finally {
            setCoreBusy(false);
        }
    }

    function update<K extends keyof DailyInput>(key: K, next: DailyInput[K]) {
        onChange({ ...value, [key]: next });
    }

    function updateReflection(itemId: number, content: string) {
        update("reflections", [...value.reflections.filter(item => item.itemId !== itemId), { itemId, content }]);
    }

    return <>
        <section className="section compass-section">
            <div className="section-heading"><h2>方向羅盤</h2><ContinuationPanel key={spaceId + ":" + value.date} client={client} spaceId={spaceId} date={value.date} compasses={compasses} revision={data.revision} onSaved={data.refresh}/><button className="plain core-picker" type="button" onClick={() => { setCoreId(data.focus?.objectiveId); setChoosing(true); }}>☆ 選擇核心目標</button></div>
            <div className="tabs" aria-label="羅盤">
                {compasses.map(item => <button type="button" key={item.id} aria-pressed={item.id === compassId} onClick={() => setCompassId(item.id)}>{item.name}</button>)}
            </div>
            {compass && <div className="compass-grid">
                {[...compass.items].sort((left, right) => left.position - right.position).map(item => <div key={item.id} className="compass-cell" data-center={item.position === 5}>
                    <TextField id={"reflection-" + item.id} label={item.label} rows={2} value={value.reflections.find(record => record.itemId === item.id)?.content ?? ""} onChange={content => updateReflection(item.id, content)}/>
                    <CompassExecution client={client} spaceId={spaceId} date={value.date} itemId={item.id} itemLabel={item.label} itemDimensionId={item.dimensionId} data={data} onCore={chooseCore}/>
                </div>)}
            </div>}
            {compass?.inactiveItems.filter(item => value.reflections.some(record => record.itemId === item.id && record.content) || data.links.some(link => link.itemId === item.id) || data.records.some(record => record.compassItemIds.includes(item.id))).map(item => <details key={item.id} className="planning-editor"><summary>其他面向 · {item.label}</summary>
                <TextField id={"reflection-" + item.id} label={item.label} rows={2} value={value.reflections.find(record => record.itemId === item.id)?.content ?? ""} onChange={content => updateReflection(item.id, content)}/>
                <CompassExecution client={client} spaceId={spaceId} date={value.date} itemId={item.id} itemLabel={item.label} itemDimensionId={item.dimensionId} data={data} onCore={chooseCore}/>
            </details>)}
        </section>
        {choosing && <Modal title="選擇今日核心目標" onClose={() => {
            if (!coreBusy) {
                setChoosing(false);
            }
        }}>
            <fieldset disabled={coreBusy}><label className="field" htmlFor="core-objective">正式目標<select id="core-objective" value={coreId ?? ""} onChange={event => setCoreId(event.target.value ? Number(event.target.value) : undefined)}><option value="">選擇目標</option>{data.goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
            {coreError && <Notice error>{coreError}</Notice>}
            <div className="planning-actions"><button type="button" onClick={() => setChoosing(false)}>取消</button><button type="button" className="primary" disabled={!coreId} onClick={selectCore}>{coreId !== undefined && coreId === data.focus?.objectiveId ? "取消核心目標" : "設為核心目標"}</button></div></fieldset>
        </Modal>}
        <FocusPanel key={spaceId + ":" + value.date + ":" + focusSelectionRevision} client={client} spaceId={spaceId} date={value.date} executionRevision={data.revision} onExecutionChanged={() => { data.refresh(); onExecutionChanged(); }}/>
        <section className="section">
            <h2>今日目標與自由筆記</h2>
            <TextField id="goal" label="今日目標" value={value.goal} onChange={text => update("goal", text)}/>
            <TextField id="journal" label="自由筆記" value={value.journal} onChange={text => update("journal", text)} rows={5}/>
        </section>
        <DailyExecutionList client={client} spaceId={spaceId} date={value.date} data={data} onCore={chooseCore}/>
        <section className="section">
            <h2>每日 PDCA</h2>
            <DailyTimePlan key={spaceId + ":" + value.date} client={client} spaceId={spaceId} date={value.date} data={data} compasses={compasses} onPlanChanged={() => setPlanRevision(previous => previous + 1)} notes={value.pdca.find(item => item.phase === Phase.Plan)?.content ?? ""} onNotes={content => update("pdca", value.pdca.map(item => item.phase === Phase.Plan ? { ...item, content } : item))}/>
            <DailyComparisonPanel key={spaceId + ":" + value.date} client={client} spaceId={spaceId} date={value.date} revision={data.revision + planRevision} notes={value.pdca.find(item => item.phase === Phase.Do)?.content ?? ""} onNotes={content => update("pdca", value.pdca.map(item => item.phase === Phase.Do ? { ...item, content } : item))}/>
            <div className="pdca-grid pdca-reflection-grid">
                {value.pdca.filter(item => item.phase !== Phase.Plan && item.phase !== Phase.Do).map(item => <TextField key={item.phase} id={"pdca-" + item.phase} label={phaseLabels[item.phase]} value={item.content} onChange={content => update("pdca", value.pdca.map(record => record.phase === item.phase ? { ...record, content } : record))}/>)}
            </div>
        </section>
        <section className="section">
            <h2>成功日記</h2>
            <TextField id="success" label="值得肯定的事情" value={value.success} onChange={text => update("success", text)}/>
        </section>
    </>;
}
