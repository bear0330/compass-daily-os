import type { ReactNode } from "react";

export function TextField({ id, label, value, onChange, rows = 3 }: {
    id: string; label: string; value: string; onChange: (value: string) => void; rows?: number;
}) {
    return <label className="field" htmlFor={id}>
        <span>{label}</span>
        <textarea id={id} rows={rows} value={value} maxLength={20000} onChange={event => onChange(event.target.value)} />
    </label>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
    return <p className={error ? "notice error" : "notice"} role={error ? "alert" : "status"}>{children}</p>;
}

export function CompassMark() {
    return <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <circle cx="16" cy="16" r="13.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M22 9 18.5 18.5 10 23 13.5 13.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M13.5 13.5 18.5 18.5 22 9Z" fill="currentColor"/>
    </svg>;
}
