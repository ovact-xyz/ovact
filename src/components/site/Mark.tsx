/*
 * Ovact mark: public/brand/mark.webp, the owner's mark (from 2026/november/28/assets/OVACT_PNG.png via
 * referensi/tools/apply-owner-assets.mjs), drawn as a CSS mask in the light ink colour: its ribbons are white-lilac with
 * shading that goes almost black, which would vanish on this dark site as a plain image; the mask keeps the shape sharp and
 * reads like the owner's own tile and banner (light ribbons on dark). Bump ?v= when the file changes.
 */
const MARK_SRC = "/brand/mark.webp?v=2615d401";

export function MarkGlyph({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      className={`markglyph ${className}`}
      style={{ width: size, height: size, WebkitMaskImage: `url(${MARK_SRC})`, maskImage: `url(${MARK_SRC})` } as React.CSSProperties}
      data-testid="brand-mark"
      aria-hidden="true"
    />
  );
}

/** Mark + name in the reference's light grotesk. */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <MarkGlyph size={Math.round(size * 1.3)} />
      <span>Ovact</span>
    </span>
  );
}
