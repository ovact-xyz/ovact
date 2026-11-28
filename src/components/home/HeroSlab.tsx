/*
 * Hero signature: the reference's huge rounded slab under the hero, redrawn as Ovact's own object, a payoff diagram. The dashed
 * line is holding alone; the gradient line is holding with a put (flat floor, then upside minus the premium). It draws in on
 * load, a spark of light travels along it, and the glow above breathes. Labels say it is the shape at expiry, not a result.
 */
const CURVE = "M70 270 L300 270 L640 70";
const HOLD = "M70 330 L640 50";

export function HeroSlab() {
  return (
    <div className="slab-wrap" aria-hidden="true">
      <div className="slab-glow" />
      <svg className="slab" viewBox="0 0 720 400" data-testid="hero-slab">
        <defs>
          <linearGradient id="slabgrad" x1="0" x2="1">
            <stop offset="0" stopColor="#7b4dff" />
            <stop offset="0.55" stopColor="#4b57f5" />
            <stop offset="1" stopColor="#2aa9c8" />
          </linearGradient>
          <radialGradient id="sparkgrad">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.4" stopColor="#8f7bff" />
            <stop offset="1" stopColor="#8f7bff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path className="shape" d="M120 20 H600 Q700 20 700 120 V400 H20 V120 Q20 20 120 20 Z" />
        <path d="M120 20 H600 Q700 20 700 120" fill="none" stroke="url(#slabgrad)" strokeWidth="1.5" opacity="0.7" />
        {[90, 150, 210, 270, 330].map((y) => (
          <line key={y} x1="60" x2="660" y1={y} y2={y} stroke="#2a283a" strokeWidth="1" />
        ))}
        <path className="hold" d={HOLD} />
        <path className="curve" d={CURVE} />
        <circle className="spark-dot" r="10" fill="url(#sparkgrad)" style={{ offsetPath: `path("${CURVE}")` } as React.CSSProperties} />
        <text x="76" y="258" fill="#8a86ae" fontFamily="var(--font-mono)" fontSize="12">
          FLOOR = STRIKE − PREMIUM
        </text>
        <text x="520" y="218" fill="#8a86ae" fontFamily="var(--font-mono)" fontSize="12">
          HELD WITH A PUT
        </text>
        <text x="420" y="118" fill="#6c6890" fontFamily="var(--font-mono)" fontSize="12">
          HELD ALONE
        </text>
        <text x="70" y="372" fill="#6c6890" fontFamily="var(--font-mono)" fontSize="11">
          VALUE AT EXPIRY → PRICE AT EXPIRY (SHAPE, NOT A RESULT)
        </text>
      </svg>
    </div>
  );
}
