import {
  companies,
  tickers,
  type Book,
  type Forecast,
  type SymbolId,
} from "../../../packages/shared/index.ts";
export type Prices = Record<SymbolId, number>;
function limit(key: string, fallback: number) {
  const str = process.env[key];
  if (!str) return fallback;
  const v = Number(str);
  if (!Number.isFinite(v) || v <= 0 || v >= 1)
    throw Error(key + " must be between zero and one");
  return v;
}
export const limits = {
  position: limit("MAX_POSITION_WEIGHT", 0.15),
  sector: limit("MAX_SECTOR_WEIGHT", 0.3),
  cash: limit("MIN_CASH_WEIGHT", 0.1),
  drawdown: limit("MAX_DRAWDOWN", 0.1),
};
export const newBook = (): Book => ({
  cash: 1000000,
  peak: 1000000,
  trades: [],
  vetoes: [],
});
export function value(book: Book, prices: Prices) {
  const holdings = tickers.map((symbol) => {
    let qty = 0,
      cost = 0,
      realized = 0;
    for (const t of book.trades.filter((t) => t.symbol === symbol)) {
      if (t.qty > 0) cost += t.qty * t.price;
      else {
        const avg = qty ? cost / qty : 0;
        realized += -t.qty * (t.price - avg);
        cost += t.qty * avg;
      }
      qty += t.qty;
    }
    // An unheld instrument needs no market call. Zero is an absent mark, never an execution price.
    const price = prices[symbol] ?? (qty === 0 ? 0 : NaN);
    if (
      !Number.isFinite(price) ||
      ((qty > 0 || prices[symbol] !== undefined) && price <= 0) ||
      price < 0 ||
      qty < 0
    )
      throw Error("Invalid mark or shares");
    return {
      symbol,
      sector: companies[symbol].sector,
      qty,
      price,
      amount: qty * price,
      unrealized: qty * price - cost,
      realized,
    };
  });
  const nav = book.cash + holdings.reduce((a, h) => a + h.amount, 0),
    peak = Math.max(nav, book.peak);
  const sectors: Record<string, number> = {};
  for (const h of holdings)
    sectors[h.sector] = (sectors[h.sector] || 0) + h.amount;
  return {
    nav,
    cash: book.cash,
    peak,
    drawdown: 1 - nav / peak,
    holdings,
    sectors,
    realized: holdings.reduce((a, h) => a + h.realized, 0),
    unrealized: holdings.reduce((a, h) => a + h.unrealized, 0),
  };
}
export function allocate(
  book: Book,
  prices: Prices,
  f: Forecast,
  target: number | "auto",
  fresh: boolean,
) {
  const v = value(book, prices),
    h = v.holdings.find((x) => x.symbol === f.symbol)!;
  if (!Number.isFinite(h.price) || h.price <= 0)
    throw Error("Execution mark unavailable");
  book.peak = v.peak;
  const weight =
    target === "auto"
      ? Math.min(
          limits.position,
          Math.max(0, (f.probability - 0.5) * 2) *
            Math.min(1, 18 / Math.max(1, f.stats.vol)),
        )
      : target;
  const qty = Math.floor((weight * v.nav) / h.price) - h.qty,
    spent = qty * h.price;
  let reason = "";
  if (!Number.isFinite(weight) || weight < 0 || weight > 1)
    reason = "Invalid target weight";
  else if (!fresh) reason = "Stale snapshot";
  else if (qty > 0 && v.drawdown >= limits.drawdown - 1e-10)
    reason = "Drawdown circuit breaker";
  else if (qty > 0 && weight > limits.position)
    reason = 100 * limits.position + "% single-position limit";
  else if (
    qty > 0 &&
    (v.sectors[h.sector] + spent) / v.nav > limits.sector + 1e-10
  )
    reason = 100 * limits.sector + "% sector limit";
  else if (qty > 0 && book.cash - spent < limits.cash * v.nav - 0.001)
    reason = 100 * limits.cash + "% cash reserve";
  else if (qty > 0 && f.probability <= 0.5)
    reason = "Insufficient relative conviction";
  else if (qty + h.qty < 0 || book.cash - spent < 0)
    reason = "Balance invariant";
  if (reason) {
    book.vetoes.push({
      at: new Date().toISOString(),
      symbol: f.symbol,
      reason,
    });
    return reason;
  }
  if (!qty) return "At target weight";
  book.cash = Math.round((book.cash - spent) * 100) / 100;
  book.trades.push({
    at: new Date().toISOString(),
    symbol: f.symbol,
    qty,
    price: h.price,
    forecast: f.id,
    reason: "Target " + (weight * 100).toFixed(1) + "%",
  });
  return "Paper allocation recorded";
}
export function stress(
  book: Book,
  prices: Prices,
  scope: "market" | "sector" | "company" | "rates",
  target: string,
  shock: number,
) {
  if (!Number.isFinite(shock) || shock < -0.95 || shock > 1)
    throw Error("Shock outside scenario bounds");
  const marks = { ...prices };
  for (const s of tickers) {
    const sector = companies[s].sector;
    const change =
      scope === "rates"
        ? sector === "Financials"
          ? -0.08
          : -0.03
        : scope === "market" ||
            (scope === "company" && target === s) ||
            (scope === "sector" && target === sector)
          ? shock
          : 0;
    if (marks[s] !== undefined) marks[s] *= 1 + change;
  }
  const before = value(book, prices),
    after = value(book, marks),
    breaches = [];
  if (after.drawdown >= limits.drawdown) breaches.push("Drawdown breaker");
  if (after.cash / after.nav < limits.cash) breaches.push("Cash reserve");
  if (after.holdings.some((h) => h.amount / after.nav > limits.position))
    breaches.push("Position concentration");
  if (Object.values(after.sectors).some((v) => v / after.nav > limits.sector))
    breaches.push("Sector concentration");
  return {
    nav: after.nav,
    loss: before.nav - after.nav,
    affected: after.holdings
      .filter((h) => h.qty && marks[h.symbol] !== prices[h.symbol])
      .map((h) => h.symbol),
    breaches,
    assumption:
      scope === "rates"
        ? "Illustrative +100 bp rate shock: financials −8%, other equities −3%."
        : (shock * 100).toFixed(1) +
          "% price move in " +
          (scope === "market" ? "all holdings" : target),
  };
}
