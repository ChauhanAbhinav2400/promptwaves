import type { Row, Stats } from "../../../packages/shared/index.ts";
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const round = (x: number, n = 4) => Number(x.toFixed(n));
export function stats(rows: Row[]): Stats {
  if (rows.length < 21)
    throw new Error("At least 21 aligned closes are required");
  const last = rows.at(-1)!,
    start = rows.at(-21)!;
  const stockReturn = last.close / start.close - 1,
    indexReturn = last.benchmark / start.benchmark - 1;
  let wins = 0,
    up = 0,
    n = 0,
    loss = 0,
    tested = 0,
    peak = rows[0].close,
    dd = 0;
  // Anchor the first window to the first session. Every outcome is scored before updating its history.
  for (let end = 20; end < rows.length; end += 20) {
    const a = rows[end - 20],
      b = rows[end],
      s = b.close / a.close,
      i = b.benchmark / a.benchmark;
    const win = Number(s > i);
    if (n >= 5) {
      loss += ((wins + 1) / (n + 2) - win) ** 2;
      tested++;
    }
    wins += win;
    up += Number(s > 1);
    n++;
  }
  const x: number[] = [],
    y: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    peak = Math.max(peak, r.close);
    dd = Math.min(dd, r.close / peak - 1);
    if (i) {
      x.push(Math.log(r.benchmark / rows[i - 1].benchmark));
      y.push(Math.log(r.close / rows[i - 1].close));
    }
  }
  const mx = mean(x),
    my = mean(y),
    variance = x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const beta =
    variance > 1e-12
      ? x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / variance
      : null;
  return {
    n,
    wins,
    base: (wins + 1) / (n + 2),
    absolute: (up + 1) / (n + 2),
    relative: round(100 * (stockReturn - indexReturn)),
    vol: round(
      100 *
        Math.sqrt(
          (y.reduce((s, v) => s + (v - my) ** 2, 0) / (y.length - 1)) * 252,
        ),
    ),
    dd: round(dd * 100),
    ma20: mean(rows.slice(-20).map((r) => r.close)),
    ma50: rows.length >= 50 ? mean(rows.slice(-50).map((r) => r.close)) : null,
    beta,
    stockReturn,
    indexReturn,
    brier: tested ? loss / tested : null,
    naive: tested ? 0.25 : null,
    tested,
  };
}
