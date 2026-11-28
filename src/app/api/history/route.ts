import { allowPublic, tooMany } from "@/lib/guard";
import { bad, fail, ok } from "@/lib/server/respond";
import { history } from "@/lib/server/rounds";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/history?market=ETH — the feed's whole Chainlink round history: [aggregator round, answer (8 decimals), updatedAt]. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "history", 30, 900))) return tooMany();
  const id = (new URL(request.url).searchParams.get("market") ?? "").toUpperCase();
  if (!/^[A-Z]{2,6}$/.test(id)) return bad("Give ?market=ETH (or NVDA, TSLA, AAPL, SPY, QQQ).");
  try {
    const h = await history(id);
    if (!h) return bad("Unknown market.");
    return ok(h, 30);
  } catch (e) {
    return fail(e);
  }
}
