import { useEffect, useState, type ComponentType } from "react";

type EditorProps = { onClose: () => void };

export function TechEditorGate() {
  const [Editor, setEditor] = useState<ComponentType<EditorProps> | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!__FEATURE_TECH_EDITOR__) return;
    void import("./TechEditor").then((module) => setEditor(() => module.TechEditor));
  }, []);

  if (!__FEATURE_TECH_EDITOR__ || !Editor) return null;
  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        Tech editor
      </button>
      {open ? <Editor onClose={() => setOpen(false)} /> : null}
    </>
  );
}
