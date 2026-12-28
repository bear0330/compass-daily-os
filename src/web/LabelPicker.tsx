import { useState } from "react";
import type { Label } from "../shared/PlanningContracts.ts";
import { LabelBadges } from "./LabelBadges.tsx";

/** Shows the chosen labels; the full list opens only when the owner wants to change them. */
export function LabelPicker({ labels, value, onChange, disabled }: {
    labels: Label[]; value: number[]; onChange: (value: number[]) => void; disabled?: boolean;
}) {
    const [expanded, setExpanded] = useState(false);
    const choices = labels.filter(label => !label.archived || value.includes(label.id)).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id);
    const action = expanded ? "收合標籤" : value.length ? "修改標籤" : "＋ 選擇標籤";

    if (!choices.length) {
        return null;
    }

    return <div className="label-picker" role="group" aria-label="標籤">
        <div className="label-summary">
            <span className="label-heading">標籤</span>
            <LabelBadges labels={choices} value={value}/>
            <button type="button" className="plain" aria-expanded={expanded} disabled={disabled} onClick={() => setExpanded(!expanded)}>{action}</button>
        </div>
        {expanded && <div className="check-options">
            {choices.map(label => <label className="check-field" key={label.id}>
                <input type="checkbox" checked={value.includes(label.id)} disabled={disabled} onChange={event => onChange(event.target.checked ? [...value, label.id] : value.filter(id => id !== label.id))}/>
                {label.name}
            </label>)}
        </div>}
    </div>;
}
