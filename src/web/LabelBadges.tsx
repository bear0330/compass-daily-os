import type { Label } from "../shared/PlanningContracts.ts";

export function LabelBadges({ labels, value }: { labels: Label[]; value: number[] }) {
    return <>{labels.filter(label => value.includes(label.id)).map(label => <span key={label.id} className="goal-label" style={{ borderColor: label.color }}>{label.name}</span>)}</>;
}
