export function dialogMaxSize(view: { width: number; height: number }): { width: number; height: number } {
  return {
    width: Math.min(960, Math.max(0, view.width - 48)),
    height: Math.min(640, Math.max(0, view.height - 48)),
  };
}
