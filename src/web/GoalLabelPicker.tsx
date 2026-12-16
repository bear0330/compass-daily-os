import type { Label } from "../shared/PlanningContracts.ts";

export function GoalLabelPicker({ labels, value, onChange, disabled }: {
    labels: Label[]; value: number[]; onChange: (value: number[]) => void; disabled?: boolean;
}) {
    const choices = labels.filter(label => !label.archived || value.includes(label.id)).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id);

    return <div className="goal-actions" role="group" aria-label="標籤">{choices.map(label => <label className="check-field" key={label.id}><input type="checkbox" checked={value.includes(label.id)} disabled={disabled} onChange={event => onChange(event.target.checked ? [...value, label.id] : value.filter(id => id !== label.id))}/>{label.name}</label>)}</div>;
}
