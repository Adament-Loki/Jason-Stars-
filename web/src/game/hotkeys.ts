export type HotkeyAction =
  | "help"
  | "research-tree"
  | "reports-cycle"
  | "designer"
  | "research"
  | "plans"
  | "diplomacy"
  | "race"
  | "submit"
  | "scores"
  | "view-normal"
  | "view-surface"
  | "view-concentration"
  | "view-value"
  | "view-population"
  | "view-noinfo"
  | "toggle-scanner"
  | "toggle-minefields"
  | "toggle-paths"
  | "toggle-names"
  | "toggle-ship-counts"
  | "escape"
  | "find"
  | "zoom-in"
  | "zoom-out"
  | "message-prev"
  | "message-next"
  | "message-first"
  | "message-last"
  | "message-go"
  | "remove-waypoint"
  | "next-own"
  | "prev-own"
  | "next-starbase"
  | "prev-starbase"
  | "production"
  | "center"
  | "toggle-fleet-planet"
  | "warp-down"
  | "warp-up"
  | "prev-seen"
  | "next-seen";

export type HotkeyEvent = {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

export const HOTKEY_HELP: { keys: string; action: string }[] = [
  { keys: "F1 or ?", action: "Open the shortcut help" },
  { keys: "F2", action: "Open Research with the tech tree" },
  { keys: "F3", action: "Cycle reports: Planets, Fleets, Battles, then close" },
  { keys: "F4", action: "Ship Designer" },
  { keys: "F5", action: "Research" },
  { keys: "F6", action: "Battle plans" },
  { keys: "F7", action: "Diplomacy" },
  { keys: "F8", action: "View your race" },
  { keys: "F9", action: "Submit turn after a confirm" },
  { keys: "F10", action: "Reports at Scores" },
  { keys: "1–6", action: "Map views" },
  { keys: "7", action: "Toggle scanner range" },
  { keys: "8", action: "Toggle minefields" },
  { keys: "9", action: "Toggle fleet paths" },
  { keys: "0", action: "Toggle planet names" },
  { keys: "Shift+0", action: "Toggle ship counts" },
  { keys: "Esc", action: "Close the open dialog, report, or help, or clear the selection" },
  { keys: "Ctrl+F", action: "Find a planet or fleet" },
  { keys: "+ / −", action: "Zoom in or out" },
  { keys: "↑ / ↓", action: "Previous or next message" },
  { keys: "Home / End", action: "First or last message" },
  { keys: "Enter", action: "Go to the selected message" },
  { keys: "Delete / Backspace", action: "Remove the selected waypoint" },
  { keys: "n / p", action: "Next or previous planet or fleet" },
  { keys: "N / P", action: "Next or previous planet with a starbase" },
  { keys: "q", action: "Open production for the selected planet" },
  { keys: "v", action: "Centre the map on the selection" },
  { keys: "f", action: "Toggle the lowest fleet or planet" },
  { keys: ", / .", action: "Decrease or increase the next leg warp" },
  { keys: "[ / ]", action: "Previous or next seen fleet" },
];

const VIEW_BY_DIGIT: Record<string, HotkeyAction> = {
  "1": "view-normal",
  "2": "view-surface",
  "3": "view-concentration",
  "4": "view-value",
  "5": "view-population",
  "6": "view-noinfo",
};

/** True when the key landed in a field that should keep the keystroke. */
export function isTypingTarget(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

/** Map a key event to a game action. Returns null when the key is not a game hotkey. */
export function hotkeyAction(event: HotkeyEvent): HotkeyAction | null {
  if (event.altKey || event.metaKey) return null;
  if (event.ctrlKey) return event.key.toLowerCase() === "f" ? "find" : null;

  if (event.key === "F1" || event.key === "?") return "help";
  if (event.key === "F2") return "research-tree";
  if (event.key === "F3") return "reports-cycle";
  if (event.key === "F4") return "designer";
  if (event.key === "F5") return "research";
  if (event.key === "F6") return "plans";
  if (event.key === "F7") return "diplomacy";
  if (event.key === "F8") return "race";
  if (event.key === "F9") return "submit";
  if (event.key === "F10") return "scores";

  if (event.shiftKey && (event.key === "0" || event.key === ")" || event.code === "Digit0")) return "toggle-ship-counts";
  if (!event.shiftKey && VIEW_BY_DIGIT[event.key]) return VIEW_BY_DIGIT[event.key] ?? null;
  if (!event.shiftKey && event.key === "7") return "toggle-scanner";
  if (!event.shiftKey && event.key === "8") return "toggle-minefields";
  if (!event.shiftKey && event.key === "9") return "toggle-paths";
  if (!event.shiftKey && event.key === "0") return "toggle-names";

  if (event.key === "Escape") return "escape";
  if (event.key === "+" || event.key === "=" || event.code === "NumpadAdd") return "zoom-in";
  if (event.key === "-" || event.key === "_" || event.code === "NumpadSubtract") return "zoom-out";
  if (event.key === "ArrowUp") return "message-prev";
  if (event.key === "ArrowDown") return "message-next";
  if (event.key === "Home") return "message-first";
  if (event.key === "End") return "message-last";
  if (event.key === "Enter") return "message-go";
  if (event.key === "Delete" || event.key === "Backspace") return "remove-waypoint";

  if (event.key === "n") return "next-own";
  if (event.key === "p") return "prev-own";
  if (event.key === "N") return "next-starbase";
  if (event.key === "P") return "prev-starbase";
  if (event.key === "q") return "production";
  if (event.key === "v") return "center";
  if (event.key === "f") return "toggle-fleet-planet";
  if (event.key === ",") return "warp-down";
  if (event.key === ".") return "warp-up";
  if (event.key === "[") return "prev-seen";
  if (event.key === "]") return "next-seen";
  return null;
}

export function cycleIndex(length: number, current: number, step: number): number {
  if (length <= 0) return -1;
  if (current < 0) return step > 0 ? 0 : length - 1;
  return (current + step + length) % length;
}
