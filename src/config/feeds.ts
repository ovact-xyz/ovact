import { MARKETS } from "@/config/markets.generated";

/*
 * The feeds OvactPaperBook is deployed with (constructor arguments, fixed forever) and how old an entry round may be at commit
 * time. ETH/USD updates around the clock; the Robinhood stock feeds follow US market hours (24/5) and stand still over weekends
 * and holidays, so they get four days.
 */
export const MAX_AGE = { crypto: 86_400, stock: 4 * 86_400 } as const;

export const BOOK_FEEDS = MARKETS.map((m) => ({ id: m.id, feed: m.feed, maxAge: MAX_AGE[m.kind] }));

/** Constructor arguments in deployment order: (address[] feeds, uint32[] maxAges). */
export const BOOK_ARGS = [BOOK_FEEDS.map((f) => f.feed), BOOK_FEEDS.map((f) => f.maxAge)] as const;
