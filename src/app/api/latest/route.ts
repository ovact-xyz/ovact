import { MARKETS } from "@/config/markets.generated";
import { allowPublic, tooMany } from "@/lib/guard";
import { fail, ok } from "@/lib/server/respond";
import { latestAll } from "@/lib/server/rounds";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/latest — the latest Chainlink round of every market Ovact offers, read live on Robinhood Chain. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "latest", 60, 1500))) return tooMany();
  try {
    const { rows, readAt } = await latestAll();
    return ok({ markets: MARKETS.map((m) => ({ id: m.id, label: m.label, kind: m.kind, feed: m.feed, description: m.feedDescription, ...rows.find((r) => r.id === m.id) })), readAt }, 10);
  } catch (e) {
    return fail(e);
  }
}
