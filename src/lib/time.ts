/** Current unix time in seconds (one place, so pages read the clock once per request). */
export const unixNow = () => Math.floor(Date.now() / 1000);
/** Today as YYYY-MM-DD (UTC). */
export const todayUtc = () => new Date().toISOString().slice(0, 10);
