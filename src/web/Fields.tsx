import { TEXT_LIMIT } from "../shared/TextLimits.ts";
import { useId, useState, type ReactNode } from "react";
import { ActionIcon, ActionIconButton } from "./ActionIconButton.tsx";
import { Modal } from "./Modal.tsx";

type TextFieldProps = {
    id: string; label: string; value: string; onChange: (value: string) => void; rows?: number;
};

export function TextField({ id, label, value, onChange, rows = 3, headingAction, compact = false, placeholder }: TextFieldProps & { headingAction?: ReactNode; compact?: boolean; placeholder?: string }) {
    const input = <textarea id={id} className={compact ? "compact-textarea" : undefined} rows={rows} placeholder={placeholder} value={value} maxLength={TEXT_LIMIT} onChange={event => onChange(event.target.value)}/>;

    if (headingAction) {
        return <div className="field">
            <div className="field-heading"><label htmlFor={id}>{label}</label>{headingAction}</div>
            {input}
        </div>;
    }

    return <label className="field" htmlFor={id}>
        <span>{label}</span>
        {input}
    </label>;
}

export function ExecutionNoteField({ value, onChange, label = "備註（選填）" }: Pick<TextFieldProps, "value" | "onChange"> & { label?: string }) {
    const id = useId();

    return <TextField id={id} label={label} value={value} onChange={onChange} rows={2} compact/>;
}

export function DailyNoteDialog({ id, title, value, onChange, onClose }: Pick<TextFieldProps, "id" | "value" | "onChange"> & { title: string; onClose: () => void }) {
    return <Modal title={title} onClose={onClose} wide initialFocusId={id}>
        <TextField id={id} label="完整內容" value={value} onChange={onChange} rows={12}/>
        <p className="muted">編輯內容會自動儲存。</p>
        <div className="planning-actions"><button type="button" className="primary" onClick={onClose}>完成編輯</button></div>
    </Modal>;
}

export function ExpandableTextField({ id, label, value, onChange, rows = 4 }: TextFieldProps) {
    const [expanded, setExpanded] = useState(false);
    const expandedId = id + "-expanded";
    const close = () => setExpanded(false);

    return <>
        <TextField id={id} label={label} value={value} onChange={onChange} rows={rows}
            headingAction={<ActionIconButton icon={ActionIcon.Expand} label={"展開編輯：" + label} aria-haspopup="dialog" onClick={() => setExpanded(true)}/>}/>
        {expanded && <DailyNoteDialog id={expandedId} title={label + " · 完整編輯"} value={value} onChange={onChange} onClose={close}/>}
    </>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
    return <p className={error ? "notice error" : "notice"} role={error ? "alert" : "status"}>{children}</p>;
}

/** Tells the owner which fields hold both their own text and text saved elsewhere. */
export function CombinedTextNotice({ names, onDismiss }: { names: string[]; onDismiss?: () => void }) {
    return <Notice error>「{names.join("、")}」在另一個視窗、裝置或助理那邊也有修改，兩份文字都已保留在欄位中，請整理後留下需要的內容。{onDismiss && <button type="button" onClick={onDismiss}>知道了</button>}</Notice>;
}

export function CompassMark() {
    return <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <circle cx="16" cy="16" r="13.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M22 9 18.5 18.5 10 23 13.5 13.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M13.5 13.5 18.5 18.5 22 9Z" fill="currentColor"/>
    </svg>;
}
