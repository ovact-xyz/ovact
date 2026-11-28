"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { decodeFunctionResult, encodeFunctionData, keccak256, toBytes } from "viem";
import { explorerTx } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { BOOK_ABI } from "@/lib/abi";
import { COMMIT_BITS, reasons } from "@/lib/bits";
import { explain, read, rpcCall, waitForReceipt } from "@/lib/client";
import type { ForwardPlan } from "@/lib/engine/forward";
import { canonical, type RunConfig } from "@/lib/engine/run";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { Tag } from "@/components/site/Kicker";
import { Roll } from "@/components/site/Roll";
import type { MarketInfo } from "@/components/run/RunView";

/*
 * Commit the current settings as a FORWARD TEST in OvactPaperBook: the book reads the entry price itself at the commit block, the
 * premium goes in as basis points of that price with the volatility and rate that produced it, and the run settles after
 * expiry from the feed round that was current then. Nothing is paid and nothing can be cancelled. The page asks the contract's
 * own checkCommit() first, so a refusal shows its reasons before the wallet opens.
 */
export function ForwardCommit({ config, plan, market }: { config: RunConfig; plan: ForwardPlan | null; market: MarketInfo }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [notebook, setNotebook] = useState(0);
  const [bits, setBits] = useState<bigint | null>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string; tx?: string; runId?: number }>({ kind: "idle" });
  const live = bookLive();
  const configHash = useMemo(() => keccak256(toBytes(canonical(config))), [config]);

  const args = useMemo(() => {
    if (!plan || plan.sigmaBps === null || plan.premiumBps === null) return null;
    return {
      feed: market.feed as `0x${string}`,
      notebook,
      tenorDays: plan.tenorDays,
      strikeBps: plan.strikeBps,
      premiumBps: plan.premiumBps,
      sigmaBps: plan.sigmaBps,
      rateBps: plan.rateBps,
      capital: BigInt(plan.capitalUnits),
      configHash,
    };
  }, [plan, market.feed, notebook, configHash]);

  useEffect(() => {
    if (!live || !args) return;
    let dead = false;
    read<bigint>({ to: CONTRACTS.book, abi: BOOK_ABI, fn: "checkCommit", args: [(w.address ?? "0x0000000000000000000000000000000000000001") as `0x${string}`, args] })
      .then((b) => !dead && setBits(BigInt(b)))
      .catch(() => !dead && setBits(null));
    return () => {
      dead = true;
    };
  }, [live, args, w.address]);

  async function commit() {
    if (!args || !w.address) return;
    setStatus({ kind: "busy", text: "Checking with the contract…" });
    try {
      const b = BigInt(await read<bigint>({ to: CONTRACTS.book, abi: BOOK_ABI, fn: "checkCommit", args: [w.address as `0x${string}`, args] }));
      setBits(b);
      if (b !== 0n) {
        setStatus({ kind: "error", text: reasons(b, COMMIT_BITS).join(" ") });
        return;
      }
      setStatus({ kind: "busy", text: "Confirm in your wallet…" });
      const tx = await w.sendTransaction({ to: CONTRACTS.book, data: encodeFunctionData({ abi: BOOK_ABI, functionName: "commit", args: [args] }) });
      setStatus({ kind: "busy", text: "Waiting for the block…", tx });
      const rc = await waitForReceipt(tx);
      if (!rc.ok) throw new Error("The transaction failed on chain.");
      const raw = await rpcCall<`0x${string}`>("eth_call", [{ to: CONTRACTS.book, data: encodeFunctionData({ abi: BOOK_ABI, functionName: "runCount" }) }, "latest"]);
      const n = Number(decodeFunctionResult({ abi: BOOK_ABI, functionName: "runCount", data: raw }) as bigint);
      setStatus({ kind: "done", tx, runId: n });
    } catch (e) {
      setStatus({ kind: "error", text: explain(e) });
    }
  }

  const floorPct = plan && plan.premiumBps !== null ? (plan.strikeBps - plan.premiumBps) / 100 : null;
  return (
    <section className="panel" id="forward" data-testid="forward-commit">
      <div className="panel-title">
        <div className="min-w-0">
          <p className="kick">Forward test · OvactPaperBook</p>
          <h2 className="h3 mt-2">Commit this setup before you know the answer</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tag kind={live ? "proto" : "concept"}>{live ? "On chain" : "Contract not deployed yet"}</Tag>
          <Tag kind="sim">Paper only</Tag>
        </div>
      </div>
      <p className="small m-0 max-w-[820px]">
        A backtest can be re-run until it looks good. A forward test cannot: the paper book reads today&apos;s {market.id} price from the
        Chainlink feed itself, stores your strike, tenor and modelled premium, and after expiry anyone settles it from the round that was
        current at expiry. No funds move, nothing can be edited or cancelled, and every result is counted in your public tally.
      </p>
      {plan ? (
        <dl className="kv mt-4" data-testid="forward-plan">
          <div>
            <dt>Feed</dt>
            <dd>{market.description}</dd>
          </div>
          <div>
            <dt>Latest price (page)</dt>
            <dd>
              ${plan.price.toLocaleString("en-US", { maximumFractionDigits: 2 })} · {new Date(plan.priceAt * 1000).toISOString().slice(11, 16)} UTC
            </dd>
          </div>
          <div>
            <dt>Strike</dt>
            <dd>{(plan.strikeBps / 100).toFixed(2)}% of entry</dd>
          </div>
          <div>
            <dt>Tenor</dt>
            <dd>{plan.tenorDays} days</dd>
          </div>
          <div>
            <dt>Volatility used</dt>
            <dd>{plan.sigmaBps === null ? "not enough history" : `${(plan.sigmaBps / 100).toFixed(2)}%`}</dd>
          </div>
          <div>
            <dt>Rate</dt>
            <dd>{(plan.rateBps / 100).toFixed(2)}%</dd>
          </div>
          <div>
            <dt>Modelled premium</dt>
            <dd data-testid="forward-premium">{plan.premiumBps === null ? "—" : `${(plan.premiumBps / 100).toFixed(2)}% of entry`}</dd>
          </div>
          <div>
            <dt>Floor at expiry</dt>
            <dd>{floorPct === null ? "—" : `${floorPct.toFixed(2)}% of entry`}</dd>
          </div>
          <div>
            <dt>Virtual capital</dt>
            <dd>${config.capital.toLocaleString("en-US")}</dd>
          </div>
          <div>
            <dt>Settings hash</dt>
            <dd>{configHash.slice(0, 18)}…</dd>
          </div>
        </dl>
      ) : (
        <p className="note mt-4">No forward plan: the feed history could not be read.</p>
      )}

      {!live ? (
        <p className="note warn mt-4" data-testid="forward-not-deployed">
          OvactPaperBook is not deployed on Robinhood Chain yet, so nothing can be committed from this page today. The preview above is
          exactly what would be sent. The contract, its tests and the deployment checker are in the repository.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="field w-[180px]">
              <span>Notebook (0 = none)</span>
              <input type="number" min={0} value={notebook} onChange={(e) => setNotebook(Math.max(0, Math.floor(Number(e.target.value) || 0)))} data-testid="f-notebook" />
            </label>
            {w.address ? (
              <button type="button" className="btn light" disabled={!args || status.kind === "busy" || (bits !== null && bits !== 0n)} onClick={commit} data-testid="commit-go">
                <Roll text="Commit forward test" />
              </button>
            ) : (
              <button type="button" className="btn light" onClick={open} data-testid="commit-connect">
                <Roll text="Connect a wallet to commit" />
              </button>
            )}
          </div>
          {bits !== null ? (
            bits === 0n ? (
              <p className="note good m-0" data-testid="commit-check">
                checkCommit() returned 0: the book would accept this commit{w.address ? "" : " (checked with a placeholder author; connect to check yours)"}.
              </p>
            ) : (
              <div className="note bad m-0" data-testid="commit-check">
                The book would refuse this commit:
                <ul className="m-0 mt-1 pl-5">
                  {reasons(bits, COMMIT_BITS).map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )
          ) : null}
          {status.kind === "busy" ? <p className="fine m-0">{status.text}</p> : null}
          {status.kind === "error" ? (
            <p role="alert" className="note bad m-0" data-testid="commit-error">
              {status.text}
            </p>
          ) : null}
          {status.kind === "done" ? (
            <p className="note good m-0" data-testid="commit-done">
              Committed as run #{status.runId}.{" "}
              {status.tx ? (
                <a className="link" href={explorerTx(status.tx)} target="_blank" rel="noreferrer">
                  Transaction
                </a>
              ) : null}{" "}
              · <Link className="link" href={`/forward#run-${status.runId}`}>Open it in the forward tests</Link>
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
