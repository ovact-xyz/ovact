/* Button label whose letters roll up on hover (the reference's per-letter 0.6 s roll, 10 ms apart). Screen readers read the plain text. */
export function Roll({ text }: { text: string }) {
  return (
    <span className="roll" aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden="true" style={{ "--i": i } as React.CSSProperties}>
          {ch}
        </span>
      ))}
    </span>
  );
}
