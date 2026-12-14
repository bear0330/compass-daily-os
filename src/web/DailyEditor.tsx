import { useState } from "react";
import { phaseLabels, type Compass, type DailyEntry, type DailyInput } from "../shared/Contracts.ts";
import { TextField } from "./Fields.tsx";
import { HTTPClient } from "./HTTPClient.ts";
import { CompassExecution, DailyExecutionList, useDailyExecution } from "./CompassExecution.tsx";

export function DailyEditor({ client, spaceId, executionRevision, value, compasses, onChange }: {
    client: HTTPClient; spaceId: number; executionRevision: number;
    value: DailyEntry; compasses: Compass[]; onChange: (value: DailyEntry) => void;
}) {
    const data = useDailyExecution(client, spaceId, value.date, executionRevision);
    const [compassId, setCompassId] = useState(compasses[0]?.id);
    const compass = compasses.find(item => item.id === compassId);

    function update<K extends keyof DailyInput>(key: K, next: DailyInput[K]) {
        onChange({ ...value, [key]: next });
    }

    function updateReflection(itemId: number, content: string) {
        update("reflections", [...value.reflections.filter(item => item.itemId !== itemId), { itemId, content }]);
    }

    return <>
        <section className="section">
            <div className="section-heading"><h2>今日狀態</h2><span className="muted">為今天留下脈絡</span></div>
            <div className="status-grid">
                <label className="field">天氣<select id="weather" value={value.weather} onChange={event => update("weather", event.target.value)}>
                    {["", "晴朗", "多雲", "陰天", "下雨", "雷雨"].map(item => <option key={item} value={item}>{item || "未記錄"}</option>)}
                </select></label>
                <label className="field">心情<select id="mood" value={value.mood} onChange={event => update("mood", event.target.value)}>
                    {["", "很好", "好", "普通", "低落", "疲憊"].map(item => <option key={item} value={item}>{item || "未記錄"}</option>)}
                </select></label>
                <label className="field">飲水（杯）<input id="water" type="number" min={0} max={7} value={value.water} onChange={event => update("water", Number(event.target.value))}/></label>
                <label className="check-field"><input type="checkbox" checked={value.exercise} onChange={event => update("exercise", event.target.checked)}/> 今日運動</label>
            </div>
        </section>
        <section className="section">
            <div className="section-heading"><h2>方向羅盤</h2><span className="muted">依需要填寫任意一格</span></div>
            <div className="tabs" aria-label="羅盤">
                {compasses.map(item => <button type="button" key={item.id} aria-pressed={item.id === compassId} onClick={() => setCompassId(item.id)}>{item.name}</button>)}
            </div>
            {compass && <div className="compass-grid">
                {compass.items.map(item => <div key={item.id} className="compass-cell" data-center={item.position === 5}>
                    <TextField id={"reflection-" + item.id} label={item.label} rows={3} value={value.reflections.find(record => record.itemId === item.id)?.content ?? ""} onChange={content => updateReflection(item.id, content)}/>
                    <CompassExecution client={client} spaceId={spaceId} date={value.date} itemId={item.id} data={data}/>
                </div>)}
            </div>}
        </section>
        <DailyExecutionList client={client} spaceId={spaceId} date={value.date} data={data}/>
        <section className="section">
            <h2>成功日記</h2>
            <TextField id="success" label="值得肯定的事情" value={value.success} onChange={text => update("success", text)}/>
            <label className="field compact">成功點數<input id="points" type="number" min={0} value={value.points ?? ""} onChange={event => update("points", event.target.value === "" ? null : Number(event.target.value))}/></label>
        </section>
        <section className="section">
            <h2>今日目標與筆記</h2>
            <TextField id="goal" label="今日目標" value={value.goal} onChange={text => update("goal", text)}/>
            <TextField id="journal" label="自由筆記" value={value.journal} onChange={text => update("journal", text)} rows={5}/>
        </section>
        <section className="section">
            <h2>每日 PDCA</h2>
            <div className="pdca-grid">
                {value.pdca.map(item => <TextField key={item.phase} id={"pdca-" + item.phase} label={phaseLabels[item.phase]} value={item.content} onChange={content => update("pdca", value.pdca.map(record => record.phase === item.phase ? { ...record, content } : record))}/>)}
            </div>
        </section>
    </>;
}
