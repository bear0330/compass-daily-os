import type { ButtonHTMLAttributes } from "react";

export enum ActionIcon {
    Edit,
    Archive,
    Refresh,
    Previous,
    Next,
    Remove,
}

const paths: Record<ActionIcon, string> = {
    [ActionIcon.Edit]: "M13.5 6.5 17.5 10.5 M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20z",
    [ActionIcon.Archive]: "M4 8h16v12H4z M3 4h18v4H3z M9 12h6",
    [ActionIcon.Refresh]: "M20 11a8 8 0 1 0-2.3 6 M20 4v7h-7",
    [ActionIcon.Previous]: "m15 5-7 7 7 7",
    [ActionIcon.Next]: "m9 5 7 7-7 7",
    [ActionIcon.Remove]: "m6 6 12 12 M18 6 6 18",
};

export function ActionIconButton({ icon, label, className, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "title" | "aria-label"> & {
    icon: ActionIcon; label: string;
}) {
    return <button {...props} type="button" className={["action-icon-button", className].filter(Boolean).join(" ")} title={label} aria-label={label}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[icon]}/></svg>
    </button>;
}
