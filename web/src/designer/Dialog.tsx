import { useEffect, useId, useRef, type ReactNode } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function Dialog(props: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  initialFocus?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = panel.current;
    const preferred = props.initialFocus ? root?.querySelector<HTMLElement>(props.initialFocus) : null;
    const first = preferred ?? root?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? root)?.focus();
    return () => {
      opener.current?.focus();
    };
  }, [props.initialFocus]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        props.onClose();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const nodes = focusable(panel.current);
      if (nodes.length === 0) {
        event.preventDefault();
        panel.current.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [props.onClose]);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div
        ref={panel}
        className={props.className ? `dialog ${props.className}` : "dialog"}
        role="dialog"
        aria-modal="true"
        aria-label={props.label}
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <span id={titleId} className="sr-only">{props.label}</span>
        {props.children}
      </div>
    </div>
  );
}

export function ConfirmDialog(props: {
  label: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog label={props.label} onClose={props.onCancel} className="confirm-dialog" initialFocus="[data-confirm-cancel]">
      <p>{props.message}</p>
      <div className="dialog-actions">
        <button type="button" data-confirm-cancel="" onClick={props.onCancel}>Cancel</button>
        <button type="button" onClick={props.onConfirm}>{props.confirmLabel}</button>
      </div>
    </Dialog>
  );
}

function focusable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => !node.hasAttribute("disabled") && node.tabIndex !== -1);
}
