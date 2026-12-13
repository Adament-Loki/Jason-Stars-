import { useEffect, useState } from "react";
import "./research.css";

const TILE = /^images\/(?:components|hulls|hull-packs\/[a-z0-9]+(?:-[a-z0-9]+)*)\/[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;

const FRAME = { sm: 22, md: 36, lg: 96, tile: 32, hull: 64 } as const;

function sharpTile(image: string): string {
  return image.replace(/\/([^/]+\.png)$/, "/128/$1");
}

export function PartIcon({ image, size = "md", category }: { image: string | null | undefined; size?: "sm" | "md" | "lg" | "tile" | "hull"; category?: string }) {
  const tile = image && TILE.test(image) ? image : null;
  const pixels = FRAME[size];
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!tile) {
      setSrc(null);
      return;
    }
    const plain = `/${tile}`;
    const sharp = `/${sharpTile(tile)}`;
    const candidates = pixels > 40 ? [sharp, plain, `${plain}?retry=1`] : [plain, sharp, `${plain}?retry=1`];
    let cancelled = false;
    let index = 0;
    const load = (url: string) => {
      const probe = new Image();
      probe.onload = () => {
        if (!cancelled) setSrc(url);
      };
      probe.onerror = () => {
        if (cancelled) return;
        index += 1;
        const next = candidates[index];
        if (next) load(next);
        else setSrc(null);
      };
      probe.src = url;
    };
    const first = candidates[0];
    if (!first) {
      setSrc(null);
      return;
    }
    setSrc(first);
    load(first);
    return () => {
      cancelled = true;
    };
  }, [tile, size, pixels]);

  return (
    <span
      className={`part-icon-frame ${size}`}
      style={src ? { backgroundImage: `url("${src}")` } : undefined}
    >
      {src ? (
        <img src={src} alt="" width={pixels} height={pixels} decoding="async" />
      ) : (
        <span className="part-icon-glyph" aria-hidden="true">{(category ?? "?").slice(0, 1)}</span>
      )}
    </span>
  );
}
