import "./research.css";

const TILE = /^images\/(?:components|hulls)\/[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;

export function PartIcon({ image, size = "md" }: { image: string | null | undefined; size?: "sm" | "md" | "lg" }) {
  const src = image && TILE.test(image) ? `/${image}` : null;
  const retina = src ? src.replace(/\/([^/]+\.png)$/, "/128/$1") : null;
  return (
    <span className={`part-icon-frame ${size}`}>
      {src ? (
        <img
          src={src}
          srcSet={retina ? `${retina} 2x` : undefined}
          alt=""
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}
