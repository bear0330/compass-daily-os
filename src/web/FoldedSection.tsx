import { useEffect, useState, type ReactNode } from "react";

/** A section that stays folded while empty and opens by itself once it holds something. */
export function FoldedSection({ title, filled, children }: { title: string; filled: boolean; children: ReactNode }) {
    const [open, setOpen] = useState(filled);

    useEffect(() => {
        if (filled) {
            setOpen(true);
        }
    }, [filled]);

    return <details className="section folded-section" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary><h2>{title}</h2></summary>
        {children}
    </details>;
}
