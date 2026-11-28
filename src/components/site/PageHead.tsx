import { Kicker } from "@/components/site/Kicker";

/* Inner page header in the reference's centred section style: mono kicker, a light headline, a lilac lead. */
export function PageHead({ kicker, title, lead, children }: { kicker: string; title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="pagehead">
      <div className="dotgrid" aria-hidden="true" />
      <div className="glow g1" aria-hidden="true" />
      <div className="wrap relative text-center">
        <Kicker label={kicker} />
        <h1 className="h1 mx-auto mt-5 max-w-[900px]" data-reveal="">
          {title}
        </h1>
        {lead ? (
          <div className="lead mx-auto mt-5 max-w-[720px]" data-reveal="" style={{ "--delay": "120ms" } as React.CSSProperties}>
            {lead}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
