import type { TurnDraft } from "./types.js";

export function note(draft: TurnDraft, text: string): void {
  if (draft.traces.includes(text)) return;
  draft.traces.push(text);
}
