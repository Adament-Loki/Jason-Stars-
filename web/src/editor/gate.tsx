import { useEffect, useState, type ComponentType } from "react";
import { currentSelection, publishSelection } from "./selection";

type EditorProps = { onClose: () => void };

export function TechEditorGate() {
  if (!__FEATURE_TECH_EDITOR__) return null;
  return (
    <button type="button" className="secondary" onClick={openTechEditor}>
      Tech editor
    </button>
  );
}

export function TechEditorWindow() {
  const [Editor, setEditor] = useState<ComponentType<EditorProps> | null>(null);

  useEffect(() => {
    const previous = document.title;
    document.title = "Tech editor · Jason Stars";
    return () => {
      document.title = previous;
    };
  }, []);

  useEffect(() => {
    if (!__FEATURE_TECH_EDITOR__) return;
    void import("./TechEditor").then((module) => setEditor(() => module.TechEditor));
  }, []);

  if (!__FEATURE_TECH_EDITOR__) return <p>The tech editor is off. Start the app with FEATURE_TECH_EDITOR=true.</p>;
  if (!Editor) return <p>Loading the tech editor.</p>;
  return (
    <main className="tech-editor-window">
      <Editor onClose={() => window.close()} />
    </main>
  );
}

function openTechEditor() {
  const part = currentSelection();
  if (part) publishSelection(part);
  const tab = window.open("", "jason-stars-tech-editor");
  if (!tab) return;
  let alreadyOpen = false;
  try {
    alreadyOpen = tab.location.href.includes("tech-editor=1");
  } catch {
    alreadyOpen = false;
  }
  if (!alreadyOpen) {
    const url = new URL(window.location.href);
    url.searchParams.set("tech-editor", "1");
    if (part) url.searchParams.set("part", part);
    tab.location.href = url.toString();
  }
  tab.focus();
}
