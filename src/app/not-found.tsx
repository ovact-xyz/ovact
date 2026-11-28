import Link from "next/link";
import { Roll } from "@/components/site/Roll";

export default function NotFound() {
  return (
    <section className="pagehead">
      <div className="dotgrid" aria-hidden="true" />
      <div className="wrap relative text-center">
        <p className="kick m-0">404 · Not in the log</p>
        <h1 className="h1 mt-6">No entry under this address.</h1>
        <Link href="/" className="btn light mt-10">
          <Roll text="Back home" />
        </Link>
      </div>
    </section>
  );
}
