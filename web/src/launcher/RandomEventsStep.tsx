import { RandomEventsEditor } from "../events/RandomEventsEditor";
import type { NewGameDraft } from "./draft";

export function RandomEventsStep({
  draft,
  onChange,
}: {
  draft: NewGameDraft;
  onChange: (patch: Partial<NewGameDraft>) => void;
}) {
  return (
    <div className="game-editor">
      <RandomEventsEditor settings={draft.randomEvents} onChange={(randomEvents) => onChange({ randomEvents })} />
    </div>
  );
}
