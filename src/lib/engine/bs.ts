/*
 * Black-Scholes for a European put (model v1). Premiums on Ovact are MODELLED with these formulas and explicit inputs; they are
 * never quotes from a market. No dividends, constant volatility and rate, exercise only at expiry.
 */

/** Standard normal CDF via the complementary error function (W. J. Cody style rational approximation, |error| < 1.2e-7). */
export function normCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? 1 - r / 2 : r / 2;
}

export type BsInput = {
  /** Spot price. */
  s: number;
  /** Strike. */
  k: number;
  /** Years to expiry. */
  t: number;
  /** Annual risk-free rate, continuous (0.04 = 4%). */
  r: number;
  /** Annual volatility (0.6 = 60%). */
  sigma: number;
};

/** Put premium. At or after expiry (t <= 0) or with no volatility it is the discounted intrinsic value. */
export function putPrice({ s, k, t, r, sigma }: BsInput): number {
  if (!(s > 0) || !(k > 0)) return 0;
  if (t <= 0) return Math.max(k - s, 0);
  if (sigma <= 0) return Math.max(k * Math.exp(-r * t) - s, 0);
  const v = sigma * Math.sqrt(t);
  const d1 = (Math.log(s / k) + (r + (sigma * sigma) / 2) * t) / v;
  const d2 = d1 - v;
  return Math.max(k * Math.exp(-r * t) * normCdf(-d2) - s * normCdf(-d1), 0);
}

/** Put delta (between -1 and 0). */
export function putDelta({ s, k, t, r, sigma }: BsInput): number {
  if (t <= 0 || sigma <= 0) return s < k ? -1 : 0;
  const d1 = (Math.log(s / k) + (r + (sigma * sigma) / 2) * t) / (sigma * Math.sqrt(t));
  return normCdf(d1) - 1;
}

/** Premium as basis points of spot, rounded UP (the paper book stores this and never makes a hedge cheaper than modelled). */
export function premiumBps(strikeBps: number, days: number, ratePct: number, volPct: number): number {
  const p = putPrice({ s: 1, k: strikeBps / 10_000, t: days / 365, r: ratePct / 100, sigma: volPct / 100 });
  return Math.max(1, Math.ceil(p * 10_000 - 1e-9));
}
