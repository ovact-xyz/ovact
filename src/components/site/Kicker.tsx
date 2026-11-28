/* The reference's mono kicker: small JetBrains Mono capitals, wide tracking, muted lilac. */
export function Kicker({ label, className = "" }: { label: string; className?: string }) {
  return (
    <p className={`kick m-0 ${className}`} data-reveal="">
      {label}
    </p>
  );
}

/** Badge for every feature: "Prototype" really runs here, "Concept" is not built, "Sample data" is not from a live source. */
export function Tag({ kind, children }: { kind: "proto" | "concept" | "sample" | "live" | "sim"; children?: React.ReactNode }) {
  const text = { proto: "Prototype", concept: "Concept", sample: "Sample data", live: "Live", sim: "Simulated" }[kind];
  return <span className={`tagx ${kind}`}>{children ?? text}</span>;
}
