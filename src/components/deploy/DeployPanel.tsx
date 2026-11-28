"use client";

import { useState } from "react";
import { encodeAbiParameters } from "viem";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { BOOK_ARGS, BOOK_FEEDS } from "@/config/feeds";
import artifacts from "@/lib/contracts/artifacts.json";
import { explain, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/* Sends the creation transaction (this build's bytecode + the encoded feed list) from the connected wallet, then prints what to
 * paste into src/config/contracts.ts and the verify-deployment command. */
export function DeployPanel() {
  const w = useWallet();
  const { open } = useWalletModal();
  const [out, setOut] = useState<{ busy?: string; err?: string; tx?: string; address?: string; block?: number }>({});
  const args = encodeAbiParameters([{ type: "address[]" }, { type: "uint32[]" }], [BOOK_ARGS[0] as `0x${string}`[], BOOK_ARGS[1].map(Number)]);
  const data = (artifacts.contracts.OvactPaperBook.creation + args.slice(2)) as `0x${string}`;

  async function deploy() {
    try {
      setOut({ busy: "Confirm in your wallet…" });
      const tx = await w.sendTransaction({ data });
      setOut({ busy: "Waiting for the block…", tx });
      const rc = await waitForReceipt(tx, 300_000);
      if (!rc.ok || !rc.contractAddress) throw new Error("The deployment failed on chain.");
      setOut({ tx, address: rc.contractAddress, block: rc.blockNumber });
    } catch (e) {
      setOut({ err: explain(e) });
    }
  }

  return (
    <div className="panel grid grid-cols-1 gap-4" data-testid="deploy-panel">
      <table className="tbl">
        <thead>
          <tr>
            <th>Market</th>
            <th>Feed</th>
            <th>Max age</th>
          </tr>
        </thead>
        <tbody>
          {BOOK_FEEDS.map((f) => (
            <tr key={f.id}>
              <td className="ink">{f.id}</td>
              <td className="mono">{f.feed}</td>
              <td>{f.maxAge / 3600} h</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine m-0">
        Creation code {(artifacts.contracts.OvactPaperBook.creation.length - 2) / 2} bytes + arguments {(args.length - 2) / 2} bytes. Network: {CHAIN.name} ({CHAIN.id}).
      </p>
      {w.address ? (
        <button type="button" className="btn light w-fit" disabled={Boolean(out.busy) || !w.onChain} onClick={deploy} data-testid="deploy-go">
          {w.onChain ? "Deploy OvactPaperBook" : `Switch the wallet to ${CHAIN.name} first`}
        </button>
      ) : (
        <button type="button" className="btn light w-fit" onClick={open}>
          Connect wallet
        </button>
      )}
      {out.busy ? <p className="fine m-0">{out.busy}</p> : null}
      {out.err ? <p className="note bad m-0">{out.err}</p> : null}
      {out.address ? (
        <div className="note good m-0 grid grid-cols-1 gap-2" data-testid="deploy-done">
          <p className="m-0">
            Deployed at{" "}
            <a className="link" href={explorerAddress(out.address)} target="_blank" rel="noreferrer">
              {out.address}
            </a>{" "}
            (block {out.block}).{" "}
            <a className="link" href={explorerTx(out.tx!)} target="_blank" rel="noreferrer">
              Transaction
            </a>
          </p>
          <pre className="mono m-0 overflow-x-auto text-[12px]">{`// src/config/contracts.ts
book: "${out.address.toLowerCase()}",
block: ${out.block},
tx: "${out.tx}",

npm run verify-deployment -- --book ${out.address.toLowerCase()} --book-tx ${out.tx}`}</pre>
        </div>
      ) : null}
    </div>
  );
}
