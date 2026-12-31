import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** A dialog that cannot be dismissed while its work is busy. */
export function Modal({ title, children, onClose, busy = false, wide = false, initialFocusId }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean; initialFocusId?: string }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    useEffect(() => {
        const element = dialog.current;
        const opener = document.activeElement;

        element?.showModal();
        const initialFocus = initialFocusId ? document.getElementById(initialFocusId) : null;
        if (initialFocus && element?.contains(initialFocus)) {
            initialFocus.focus({ preventScroll: true });
        }

        return () => {
            element?.close();
            if (opener instanceof HTMLElement && opener.isConnected) {
                opener.focus({ preventScroll: true });
            }
        };
    }, []);

    function close() {
        if (!busy) {
            onClose();
        }
    }

    return createPortal(<dialog ref={dialog} className={wide ? "modal modal-wide" : "modal"} aria-labelledby={titleId} onCancel={event => {
        event.preventDefault();
        close();
    }}>
        <header className="modal-heading"><h2 id={titleId}>{title}</h2><button className="icon-button" type="button" aria-label="關閉" onClick={close}>×</button></header>
        <div className="modal-body">{children}</div>
    </dialog>, document.body);
}
