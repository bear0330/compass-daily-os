import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => { element?.close(); };
    }, []);

    return createPortal(<dialog ref={dialog} className="modal" aria-labelledby={titleId} onCancel={event => {
        event.preventDefault();
        onClose();
    }}>
        <header className="modal-heading"><h2 id={titleId}>{title}</h2><button className="icon-button" type="button" aria-label="關閉" onClick={onClose}>×</button></header>
        <div className="modal-body">{children}</div>
    </dialog>, document.body);
}
