import { useEffect, useRef, useState } from "react";

export function DesignerToolbar(props: {
  kind: "ship" | "starbase";
  host: "empire" | "standalone";
  hullBuilder: boolean;
  builder: boolean;
  previewAs: boolean;
  name: string;
  nameDisabled: boolean;
  saveDisabled: boolean;
  saveLabel: string;
  cancelDisabled: boolean;
  copyDisabled: boolean;
  deleteDisabled: boolean;
  onKind: (kind: "ship" | "starbase") => void;
  onName: (value: string) => void;
  onNameBlur: () => void;
  onSave: () => void;
  onCancel: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onNew: () => void;
  onPreviewAs: (value: boolean) => void;
  onToggleBuilder: () => void;
  onHelp: () => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (menu.current && !menu.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="designer-toolbar" role="toolbar" aria-label="Designer">
      <h1 className="sr-only">Ship & Starbase Designer</h1>
      <button type="button" aria-pressed={props.kind === "ship"} onClick={() => props.onKind("ship")}>Ships</button>
      <button type="button" aria-pressed={props.kind === "starbase"} onClick={() => props.onKind("starbase")}>Starbases</button>
      <label className="toolbar-name">
        Name
        <input
          aria-label="Design name"
          value={props.name}
          disabled={props.nameDisabled}
          onChange={(event) => props.onName(event.target.value)}
          onBlur={props.onNameBlur}
        />
      </label>
      <button type="button" onClick={props.onSave} disabled={props.saveDisabled}>{props.saveLabel}</button>
      <button type="button" onClick={props.onCancel} disabled={props.cancelDisabled}>Cancel</button>
      <button type="button" onClick={props.onCopy} disabled={props.copyDisabled}>Copy</button>
      <button type="button" onClick={props.onDelete} disabled={props.deleteDisabled}>Delete</button>
      <button type="button" title="Start a design from a hull" onClick={props.onNew}>New design...</button>
      <div className="toolbar-more" ref={menu}>
        <button type="button" aria-label="More" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((current) => !current)}>⋯</button>
        {open ? (
          <div className="toolbar-menu" role="menu">
            {props.host === "standalone" ? (
              <label className="preview-as">
                <input type="checkbox" checked={props.previewAs} onChange={(event) => props.onPreviewAs(event.target.checked)} />
                Preview as
              </label>
            ) : null}
            {props.host === "standalone" && props.hullBuilder ? (
              <button type="button" role="menuitem" aria-pressed={props.builder} onClick={() => { props.onToggleBuilder(); setOpen(false); }}>
                {props.builder ? "Design" : "Hull Builder"}
              </button>
            ) : null}
            <button type="button" role="menuitem" onClick={() => { props.onHelp(); setOpen(false); }}>Help</button>
            <button type="button" role="menuitem" onClick={props.onClose}>Close</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
