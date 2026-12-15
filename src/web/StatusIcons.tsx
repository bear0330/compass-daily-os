import type { DailyInput } from "../shared/Contracts.ts";

type IconOption = { value: string; icon: string };

const weatherOptions: IconOption[] = [
    { value: "晴朗", icon: "☀️" },
    { value: "多雲", icon: "🌤️" },
    { value: "陰天", icon: "☁️" },
    { value: "下雨", icon: "🌧️" },
    { value: "雷雨", icon: "⛈️" },
];

const moodOptions: IconOption[] = [
    { value: "很好", icon: "😃" },
    { value: "好", icon: "🙂" },
    { value: "普通", icon: "😐" },
    { value: "低落", icon: "🙁" },
    { value: "疲憊", icon: "😓" },
];

function IconChoices({ label, value, options, onChange }: {
    label: string; value: string; options: IconOption[]; onChange: (value: string) => void;
}) {
    return <div className="status-group" role="group" aria-label={label}>
        <span className="status-label">{label}</span>
        <div className="icon-choices">
            {options.map(option => <button type="button" className="status-icon" key={option.value} title={option.value}
                aria-label={label + "：" + option.value} aria-pressed={value === option.value}
                onClick={() => onChange(value === option.value ? "" : option.value)}>
                <span aria-hidden="true">{option.icon}</span>
            </button>)}
        </div>
        <span className="status-value">{value || "—"}</span>
    </div>;
}

export function SettingsIcon() {
    return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m10 3-.5 2.3-2 .9-2-.9-2.2 3.8 1.7 1.5v2.8l-1.7 1.5 2.2 3.8 2-.9 2 .9.5 2.3h4l.5-2.3 2-.9 2 .9 2.2-3.8-1.7-1.5v-2.8l1.7-1.5-2.2-3.8-2 .9-2-.9L14 3z"/>
        <circle cx="12" cy="12" r="3"/>
    </svg>;
}

export function DailyStatus({ value, onChange, disabled }: {
    value: DailyInput; onChange: (value: Pick<DailyInput, "weather" | "mood" | "water" | "exercise">) => void; disabled: boolean;
}) {
    function update<K extends "weather" | "mood" | "water" | "exercise">(key: K, next: DailyInput[K]) {
        onChange({ weather: value.weather, mood: value.mood, water: value.water, exercise: value.exercise, [key]: next });
    }

    return <fieldset className="daily-status" disabled={disabled} aria-label="今日狀態">
        <IconChoices label="天氣" value={value.weather} options={weatherOptions} onChange={next => update("weather", next)}/>
        <IconChoices label="心情" value={value.mood} options={moodOptions} onChange={next => update("mood", next)}/>
        <div className="status-group" role="group" aria-label="飲水杯數">
            <span className="status-label">飲水</span>
            <button type="button" className="status-step" aria-label="減少一杯" disabled={value.water === 0} onClick={() => update("water", value.water - 1)}>−</button>
            <button type="button" className="status-icon water-icon" aria-label="增加一杯水" title="增加一杯水" disabled={value.water === 7} onClick={() => update("water", value.water + 1)}><span aria-hidden="true">🥛</span></button>
            <span className="water-count" aria-live="polite">{value.water}/7</span>
        </div>
        <div className="status-group" role="group" aria-label="運動">
            <span className="status-label">運動</span>
            <button type="button" className="status-icon" aria-label="今日運動" aria-pressed={value.exercise} title="今日運動" onClick={() => update("exercise", !value.exercise)}><span aria-hidden="true">🏃</span></button>
        </div>
    </fieldset>;
}
