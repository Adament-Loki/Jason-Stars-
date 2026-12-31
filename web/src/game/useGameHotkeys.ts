import { useEffect, useRef } from "react";
import { hotkeyAction, isTypingTarget, type HotkeyAction } from "./hotkeys";

export function useGameHotkeys(enabled: boolean, onAction: (action: HotkeyAction) => void): void {
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target as { tagName?: string; isContentEditable?: boolean } | null)) return;
      const action = hotkeyAction(event);
      if (!action) return;
      event.preventDefault();
      actionRef.current(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
