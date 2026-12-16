import { useState } from "react";
import { phaseLabels } from "../shared/Contracts.ts";
import type { PersonalDailyField, PersonalDailyState, PersonalDailyValue } from "../shared/PersonalDailyContracts.ts";

const labels: Record<PersonalDailyField, string> = {
    journal: "自由筆記", goal: "今日目標", weather: "天氣", mood: "心情", water: "飲水杯數", exercise: "運動",
    success: "成功日記", pdca: "PDCA",
};

class SourceValueFormat {
    static display(value: PersonalDailyValue[PersonalDailyField]) {
        if (Array.isArray(value)) {
            return value.map(item => phaseLabels[item.phase] + "：" + (item.content || "—")).join("\n");
        }
        if (typeof value === "boolean") {
            return value ? "是" : "否";
        }

        return String(value) || "—";
    }
}

export function PersonalDailyReview({ state, value, onResolve }: {
    state: PersonalDailyState; value: PersonalDailyValue; onResolve: (value: PersonalDailyValue, fields: PersonalDailyField[]) => void;
}) {
    const [choices, setChoices] = useState<Partial<Record<PersonalDailyField, number>>>({});
    const fields = state.conflictFields;

    function apply() {
        const next = { ...value };
        function assign<K extends PersonalDailyField>(field: K) {
            const source = state.sources.find(item => item.entryId === choices[field]);
            if (source) {
                next[field] = source.value[field];
            }
        }

        fields.forEach(assign);
        onResolve(next, fields);
    }

    return <section className="section">
        <h2>整理原有每日紀錄</h2>
        <p className="muted">同一天的空間紀錄不一致。請為每個欄位選擇起始內容，再於下方修改或合併。原始資料會保留。</p>
        {fields.map(field => <fieldset key={field} className="migration-field">
            <legend>{labels[field]}</legend>
            {state.sources.map(source => <label className="migration-choice" key={source.entryId}>
                <input type="radio" name={"migration-" + field} checked={choices[field] === source.entryId} onChange={() => setChoices(previous => ({ ...previous, [field]: source.entryId }))}/>
                <span><strong>{source.spaceName}</strong><span className="migration-value">{SourceValueFormat.display(source.value[field])}</span></span>
            </label>)}
        </fieldset>)}
        <button type="button" className="primary" disabled={fields.some(field => choices[field] === undefined)} onClick={apply}>套用選擇，繼續整理</button>
    </section>;
}

export function PersonalDailySources({ state }: { state: PersonalDailyState }) {
    if (!state.sources.length) {
        return null;
    }

    return <details className="planning-editor"><summary>改版前的每日資料來源（{state.sources.length}）</summary>
        {state.sources.map(source => <details key={source.entryId}><summary>{source.spaceName}</summary>
            {Object.entries(labels).map(([field, label]) => <div key={field} className="migration-value"><strong>{label}</strong><p>{SourceValueFormat.display(source.value[field as PersonalDailyField])}</p></div>)}
        </details>)}
    </details>;
}
