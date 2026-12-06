const CHANNEL = "jason-stars-tech-selection";
const STORAGE = "jason-stars-selected-part";

export function publishSelection(partId: string): void {
  sessionStorage.setItem(STORAGE, partId);
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ partId });
  channel.close();
}

export function currentSelection(): string | null {
  return sessionStorage.getItem(STORAGE);
}

export function subscribeSelection(onPart: (partId: string) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<{ partId?: string }>) => {
    const partId = event.data?.partId;
    if (partId) onPart(partId);
  };
  return () => channel.close();
}

export function publishResearchChanged(): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ researchChanged: true });
  channel.close();
}

export function subscribeResearchChanged(onChange: () => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<{ researchChanged?: boolean }>) => {
    if (event.data?.researchChanged) onChange();
  };
  return () => channel.close();
}

export function pathForPart(files: Readonly<Record<string, string>>, partId: string): string | null {
  for (const [path, text] of Object.entries(files)) {
    try {
      const document = JSON.parse(text) as { id?: string };
      if (document.id === partId) return path;
    } catch {
      // A file that is not JSON cannot be the selected part.
    }
  }
  return null;
}
