import { useEffect, useRef, useState } from "react";
import { FIELDS, FIELD_LABEL, contentHash, openEditor, redoEdit, replaceFile, undoEdit, type EditorSession } from "@jason-stars/engine/research/client";
import { currentSelection, pathForPart, subscribeSelection } from "./selection";

type EditorFile = { path: string; text: string; hash: string };

export function TechEditor({ onClose }: { onClose: () => void }) {
  const [csrf, setCsrf] = useState("");
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [session, setSession] = useState<EditorSession | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const filesRef = useRef<Record<string, string>>({});
  filesRef.current = session?.files ?? {};

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tech-editor/session", { headers: { "x-role": "admin" } })
      .then((response) => response.json())
      .then((body: { csrf?: string; files?: EditorFile[]; message?: string }) => {
        if (cancelled) return;
        if (!body.csrf || !body.files) {
          setError(body.message ?? "The tech editor is not available.");
          return;
        }
        const files: Record<string, string> = {};
        const nextHashes: Record<string, string> = {};
        for (const file of body.files) {
          files[file.path] = file.text;
          nextHashes[file.path] = file.hash;
        }
        setCsrf(body.csrf);
        setBaseline(files);
        setHashes(nextHashes);
        setSession(openEditor(files));
        const partId = new URLSearchParams(window.location.search).get("part") ?? currentSelection();
        setSelected((partId && pathForPart(files, partId)) || body.files[0]?.path || "");
      })
      .catch(() => {
        if (!cancelled) setError("Could not reach the server.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return subscribeSelection((partId) => {
      const path = pathForPart(filesRef.current, partId);
      if (path) setSelected(path);
    });
  }, []);

  const text = session && selected ? session.files[selected] ?? "" : "";
  const parsed = parsePart(text);

  function update(next: string) {
    if (!session || !selected) return;
    setSession(replaceFile(session, selected, next));
  }

  function setLevel(field: string, value: number) {
    if (!parsed || !Number.isInteger(value)) return;
    const next = { ...parsed, techLevel: { ...parsed.techLevel, [field]: value } };
    update(`${JSON.stringify(next, null, 2)}\n`);
  }

  async function save() {
    if (!session) return;
    const files = Object.entries(session.files)
      .filter(([path, value]) => baseline[path] !== value)
      .map(([path, value]) => ({ path, text: value, hash: hashes[path] ?? "" }));
    const removed = Object.keys(baseline)
      .filter((path) => session.files[path] === undefined)
      .map((path) => ({ path, text: "", hash: hashes[path] ?? "", deleted: true }));
    setError(null);
    const response = await fetch("/api/tech-editor/files", {
      method: "PUT",
      headers: { "content-type": "application/json", "x-role": "admin", "x-csrf": csrf },
      body: JSON.stringify({ files: [...files, ...removed] }),
    });
    const body = (await response.json()) as { message?: string; files?: { path: string; text: string }[] };
    if (!response.ok) {
      setError(body.message ?? "Save failed.");
      return;
    }
    const written = body.files ?? [];
    const nextHashes = { ...hashes };
    const nextFiles = { ...session.files };
    const nextBaseline = { ...baseline };
    for (const file of written) {
      nextHashes[file.path] = contentHash(file.text);
      nextFiles[file.path] = file.text;
      nextBaseline[file.path] = file.text;
    }
    setHashes(nextHashes);
    setBaseline(nextBaseline);
    setSession({ files: nextFiles, undoStack: [], redoStack: [] });
    const others = written.filter((file) => !files.some((change) => change.path === file.path) && !removed.some((change) => change.path === file.path));
    setStatus(others.length > 0 ? `Saved. Updated slot numbers on ${others.length} other component${others.length === 1 ? "" : "s"}.` : "Saved.");
  }

  return (
    <section className="tech-editor" data-tech-editor-root aria-label="Tech editor">
      <header>
        <h2>Tech editor</h2>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      {error ? <p role="alert">{error}</p> : null}
      {status ? <p role="status">{status}</p> : null}
      {!session ? <p>Loading the library.</p> : (
        <div className="tech-editor-body">
          <label>
            Part file
            <select value={selected} onChange={(event) => setSelected(event.target.value)}>
              {Object.keys(session.files).map((path) => (
                <option key={path} value={path}>{path}</option>
              ))}
            </select>
          </label>
          {parsed ? (
            <div className="tech-editor-levels">
              {FIELDS.map((field) => (
                <label key={field}>
                  {FIELD_LABEL[field]}
                  <input
                    type="number"
                    min={0}
                    max={42}
                    value={parsed.techLevel[field] ?? 0}
                    onChange={(event) => setLevel(field, Number(event.target.value))}
                  />
                </label>
              ))}
            </div>
          ) : <p>This file is not a part, or its JSON is invalid.</p>}
          <textarea aria-label="Part JSON" value={text} spellCheck={false} onChange={(event) => update(event.target.value)} />
          <div>
            <button type="button" onClick={() => session && setSession(undoEdit(session))}>Undo</button>
            <button type="button" onClick={() => session && setSession(redoEdit(session))}>Redo</button>
            <button type="button" onClick={() => void save()}>Save</button>
          </div>
        </div>
      )}
    </section>
  );
}

function parsePart(text: string): { techLevel: Record<string, number> } | null {
  try {
    const document = JSON.parse(text) as { techLevel?: Record<string, number> };
    if (!document.techLevel) return null;
    return { ...document, techLevel: document.techLevel };
  } catch {
    return null;
  }
}
