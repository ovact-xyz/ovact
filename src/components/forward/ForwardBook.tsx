"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { encodeFunctionData, keccak256, toBytes } from "viem";
import { explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS } from "@/config/contracts";
import { BOOK_ABI } from "@/lib/abi";
import { reasons, SETTLE_BITS } from "@/lib/bits";
import { explain, read, waitForReceipt } from "@/lib/client";
import { modelCheck } from "@/lib/engine/forward";
import type { BookRun, BookView } from "@/lib/server/book";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { Tag } from "@/components/site/Kicker";
import { Roll } from "@/components/site/Roll";

/*
 * Every forward test in OvactPaperBook, read live from the contract (state) and its events (transactions). Expired runs can be
 * settled by anyone: the server names the Chainlink round that was current at expiry, the contract's checkSettle() confirms it
 * before the wallet opens, and settle() checks it again on chain.
 */

const P8 = 1e8;
const usd = (raw: string, scale = P8) => {
  const n = Number(raw) / scale;
  return `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const when = (t: number) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "—");

export function ForwardBook({ initial }: { initial: BookView | null }) {
  const [view, setView] = useState<BookView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let dead = false;
    fetch("/api/book", { cache: "no-store" })
      .then(async (r) => {
        const b = (await r.json()) as BookView & { error?: string };
        if (dead) return;
        if (!r.ok) setError(b.error ?? "The book could not be read.");
        else {
          setView(b);
          setError(null);
        }
      })
      .catch(() => !dead && setError("Network error."));
    return () => {
      dead = true;
    };
  }, [tick]);

  if (!view?.deployed) {
    return (
      <div className="panel" data-testid="book-not-deployed">
        <div className="panel-title">
          <h2 className="h3">OvactPaperBook</h2>
          <Tag kind="concept">Not deployed yet</Tag>
        </div>
        <p className="m-0 max-w-[820px]">
          The contract is written and tested (unit, fuzz, invariant and Robinhood Chain fork tests) but not deployed yet, so there are no
          forward tests to show. Nothing on this page is invented: once it is live, every run listed here is read from the contract.
          Until then the <Link className="link" href="/run">run page</Link> shows exactly what a commit would send.
        </p>
        {error ? <p className="note bad mt-4">{error}</p> : null}
      </div>
    );
  }

  const t = view.tally;
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="panel" data-testid="book-summary">
        <div className="panel-title">
          <div className="min-w-0">
            <p className="kick">OvactPaperBook · live</p>
            <h2 className="h3 mt-2">
              <a className="link" href={explorerAddress(view.address!)} target="_blank" rel="noreferrer">
                {shortAddress(view.address!, 10, 8)}
              </a>
            </h2>
          </div>
          <button type="button" className="rq-btn" onClick={() => setTick((k) => k + 1)}>
            Refresh
          </button>
        </div>
        <div className="stats">
          <div className="stat">
            <div className="k">Runs committed</div>
            <div className="v num" data-testid="book-count">{view.count}</div>
            <div className="s">{view.notebooks} notebook{view.notebooks === 1 ? "" : "s"}</div>
          </div>
          <div className="stat">
            <div className="k">Settled</div>
            <div className="v num">{t?.settled ?? 0}</div>
            <div className="s">put paid in {t?.putPaid ?? 0}</div>
          </div>
          <div className="stat">
            <div className="k">Hedge ahead of holding</div>
            <div className="v num">
              {t?.hedgeAhead ?? 0} / {t?.settled ?? 0}
            </div>
            <div className="s">settled runs</div>
          </div>
          <div className="stat">
            <div className="k">Sum, hedged − alone</div>
            <div className="v num">{t ? usd((BigInt(t.sumHedged) - BigInt(t.sumHold)).toString()) : "—"}</div>
            <div className="s">paper USD, all settled runs</div>
          </div>
        </div>
        {view.scanned && view.scanned.gaps.length ? <p className="note warn mt-4">Some blocks could not be scanned for transactions; run state above is still read directly from the contract.</p> : null}
        {error ? <p className="note bad mt-4">{error}</p> : null}
      </div>

      {view.runs.length === 0 ? (
        <p className="note">No forward test has been committed yet. Commit the first one from the <Link className="link" href="/run#forward">run page</Link>.</p>
      ) : (
        view.runs.map((r) => <RunCard key={r.id} r={r} onDone={() => setTick((k) => k + 1)} />)
      )}
      <NotebookTools onDone={() => setTick((k) => k + 1)} />
    </div>
  );
}

function RunCard({ r, onDone }: { r: BookRun; onDone: () => void }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [state, setState] = useState<{ busy?: string; err?: string; tx?: string }>({});
  const tenorDays = Math.round((r.expiry - r.committedAt) / 86400);
  const mc = modelCheck({ strikeBps: r.strikeBps, premiumBps: r.premiumBps, sigmaBps: r.sigmaBps, rateBps: r.rateBps, tenorDays });
  const settled = r.status === "settled";
  const diff = settled ? BigInt(r.hedgedResult) - BigInt(r.holdResult) : 0n;

  async function settle() {
    if (!r.settleHint || !w.address) return;
    try {
      setState({ busy: "Checking the round with the contract…" });
      const bits = BigInt(await read<bigint>({ to: CONTRACTS.book, abi: BOOK_ABI, fn: "checkSettle", args: [BigInt(r.id), BigInt(r.settleHint.roundId)] }));
      if (bits !== 0n) {
        setState({ err: reasons(bits, SETTLE_BITS).join(" ") });
        return;
      }
      setState({ busy: "Confirm in your wallet…" });
      const tx = await w.sendTransaction({ to: CONTRACTS.book, data: encodeFunctionData({ abi: BOOK_ABI, functionName: "settle", args: [BigInt(r.id), BigInt(r.settleHint.roundId)] }) });
      setState({ busy: "Waiting for the block…", tx });
      const rc = await waitForReceipt(tx);
      if (!rc.ok) throw new Error("The transaction failed on chain.");
      setState({ tx });
      onDone();
    } catch (e) {
      setState({ err: explain(e) });
    }
  }

  return (
    <article className="panel" id={`run-${r.id}`} data-testid={`book-run-${r.id}`}>
      <div className="panel-title">
        <div className="min-w-0">
          <p className="kick">
            Run #{r.id} · {r.market ?? "unlisted feed"} · {r.notebook ? `notebook ${r.notebook}` : "no notebook"}
          </p>
          <h3 className="h3 mt-2">
            {(r.strikeBps / 100).toFixed(2)}% put, {tenorDays} days, {usd(r.capital)} virtual
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tag kind={settled ? "proto" : r.status === "expired" ? "concept" : "live"} >{settled ? "Settled" : r.status === "expired" ? "Expired, waiting to settle" : "Open"}</Tag>
          <Tag kind={mc.matches ? "proto" : "concept"}>{mc.matches ? "Premium matches model v1" : `Premium differs from model v1 (${mc.expected} bps)`}</Tag>
        </div>
      </div>
      <dl className="kv">
        <div>
          <dt>Author</dt>
          <dd>
            <a className="link" href={explorerAddress(r.author)} target="_blank" rel="noreferrer">
              {shortAddress(r.author)}
            </a>
          </dd>
        </div>
        <div>
          <dt>Committed</dt>
          <dd>{when(r.committedAt)}</dd>
        </div>
        <div>
          <dt>Expiry</dt>
          <dd>{when(r.expiry)}</dd>
        </div>
        <div>
          <dt>Entry (read by the book)</dt>
          <dd>
            {usd(r.entryPrice)} · round {r.entryRound}
          </dd>
        </div>
        <div>
          <dt>Strike</dt>
          <dd>{usd(r.strike)}</dd>
        </div>
        <div>
          <dt>Premium (modelled)</dt>
          <dd>
            {usd(r.premium)} · {(r.premiumBps / 100).toFixed(2)}%
          </dd>
        </div>
        <div>
          <dt>Model inputs</dt>
          <dd>
            vol {(r.sigmaBps / 100).toFixed(2)}% · rate {(r.rateBps / 100).toFixed(2)}%
          </dd>
        </div>
        <div>
          <dt>Units</dt>
          <dd>{(Number(r.units) / 1e18).toFixed(6)}</dd>
        </div>
        {settled ? (
          <>
            <div>
              <dt>Price at expiry</dt>
              <dd>
                {usd(r.settlePrice)} · round {r.settleRound}
              </dd>
            </div>
            <div>
              <dt>Held alone</dt>
              <dd className={BigInt(r.holdResult) >= 0n ? "pos" : "neg"}>{usd(r.holdResult)}</dd>
            </div>
            <div>
              <dt>With the put</dt>
              <dd className={BigInt(r.hedgedResult) >= 0n ? "pos" : "neg"}>{usd(r.hedgedResult)}</dd>
            </div>
            <div>
              <dt>Put paid</dt>
              <dd>{usd(r.payout)}</dd>
            </div>
            <div>
              <dt>Hedged − alone</dt>
              <dd className={diff >= 0n ? "pos" : "neg"}>{usd(diff.toString())}</dd>
            </div>
          </>
        ) : null}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3 small">
        {r.commitTx ? (
          <a className="link" href={explorerTx(r.commitTx)} target="_blank" rel="noreferrer">
            Commit transaction
          </a>
        ) : null}
        {r.settleTx ? (
          <a className="link" href={explorerTx(r.settleTx)} target="_blank" rel="noreferrer">
            Settle transaction
          </a>
        ) : null}
        <span className="fine">settings hash {r.configHash.slice(0, 14)}…</span>
      </div>
      {r.status === "expired" ? (
        <div className="mt-4 grid grid-cols-1 gap-2">
          {r.settleHint ? (
            <p className="fine m-0">
              Round current at expiry (from the feed history): {r.settleHint.roundId} at {when(r.settleHint.updatedAt)}, {usd(r.settleHint.price)}. The
              contract checks it again.
            </p>
          ) : (
            <p className="fine m-0">The round at expiry could not be found in the server&apos;s history yet.</p>
          )}
          {w.address ? (
            <button type="button" className="btn light sm w-fit" disabled={!r.settleHint || Boolean(state.busy)} onClick={settle} data-testid={`settle-${r.id}`}>
              <Roll text="Settle this run" />
            </button>
          ) : (
            <button type="button" className="btn dark sm w-fit" onClick={open}>
              <Roll text="Connect to settle (anyone can)" />
            </button>
          )}
          {state.busy ? <p className="fine m-0">{state.busy}</p> : null}
          {state.err ? (
            <p role="alert" className="note bad m-0">
              {state.err}
            </p>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function NotebookTools({ onDone }: { onDone: () => void }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [title, setTitle] = useState("");
  const [nb, setNb] = useState("");
  const [writer, setWriter] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; err?: string; busy?: string }>({});

  async function send(data: `0x${string}`, done: string) {
    try {
      setMsg({ busy: "Confirm in your wallet…" });
      const tx = await w.sendTransaction({ to: CONTRACTS.book, data });
      setMsg({ busy: "Waiting for the block…" });
      const rc = await waitForReceipt(tx);
      if (!rc.ok) throw new Error("The transaction failed on chain.");
      setMsg({ ok: done });
      onDone();
    } catch (e) {
      setMsg({ err: explain(e) });
    }
  }

  return (
    <section className="panel" data-testid="notebooks">
      <div className="panel-title">
        <h2 className="h3">Notebooks</h2>
        <Tag kind="proto" />
      </div>
      <p className="small m-0 max-w-[820px]">
        A notebook groups forward tests under one owner and keeps its own tally. The owner can let other wallets write into it. Only the
        hash of the title goes on chain.
      </p>
      {!w.address ? (
        <button type="button" className="btn dark sm mt-4" onClick={open}>
          <Roll text="Connect to open a notebook" />
        </button>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <form
            className="grid grid-cols-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) void send(encodeFunctionData({ abi: BOOK_ABI, functionName: "openNotebook", args: [keccak256(toBytes(title.trim()))] }), "Notebook opened. Its number is the notebook count above.");
            }}
          >
            <label className="field">
              <span>New notebook title</span>
              <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="ETH hedges, winter" data-testid="nb-title" />
            </label>
            <button type="submit" className="btn light sm w-fit" disabled={!title.trim()} data-testid="nb-open">
              <Roll text="Open notebook" />
            </button>
          </form>
          <form
            className="grid grid-cols-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^\d+$/.test(nb) && /^0x[0-9a-fA-F]{40}$/.test(writer)) void send(encodeFunctionData({ abi: BOOK_ABI, functionName: "setWriter", args: [BigInt(nb), writer as `0x${string}`, true] }), "Writer added.");
            }}
          >
            <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
              <label className="field">
                <span>Notebook</span>
                <input value={nb} onChange={(e) => setNb(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
              </label>
              <label className="field">
                <span>Writer address</span>
                <input value={writer} onChange={(e) => setWriter(e.target.value.trim())} placeholder="0x…" />
              </label>
            </div>
            <button type="submit" className="btn dark sm w-fit" disabled={!/^\d+$/.test(nb) || !/^0x[0-9a-fA-F]{40}$/.test(writer)}>
              <Roll text="Add writer" />
            </button>
          </form>
        </div>
      )}
      {msg.busy ? <p className="fine mt-3">{msg.busy}</p> : null}
      {msg.ok ? <p className="note good mt-3">{msg.ok}</p> : null}
      {msg.err ? (
        <p role="alert" className="note bad mt-3">
          {msg.err}
        </p>
      ) : null}
    </section>
  );
}
