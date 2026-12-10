import type { Desk, Snapshot } from "../../../packages/shared/index.ts";
/** Fail closed on a provider or corporate-action basis change for open paper lots. */
export function comparableMarks(d: Desk, current: Snapshot[]) {
  for (const s of current) {
    const lots = d.book.trades.filter((t) => t.symbol === s.symbol);
    if (lots.reduce((n, t) => n + t.qty, 0) === 0) continue;
    const ids = new Set(lots.filter((t) => t.qty > 0).map((t) => t.forecast));
    for (const id of ids) {
      const f = d.forecasts.find((f) => f.id === id),
        old = f?.snapshotId ? d.snapshots?.[f.snapshotId] : undefined;
      if (!old)
        throw Error(
          "Paper valuation suspended: original lot snapshot unavailable",
        );
      if (s.mode === "Synthetic" && old.mode === "Synthetic") continue;
      if (s.mode !== old.mode)
        throw Error("Paper valuation suspended: research context changed");
      if (!s.metadata || !old.metadata) {
        if (s.provider !== old.provider)
          throw Error(
            "Paper valuation suspended: provider marks cannot be reconciled",
          );
        continue;
      }
      if (
        s.metadata.isin !== old.metadata.isin ||
        s.metadata.exchange !== old.metadata.exchange ||
        s.metadata.convention !== old.metadata.convention ||
        s.metadata.actionsHash !== old.metadata.actionsHash
      )
        throw Error(
          "Paper valuation suspended: instrument or corporate-action basis changed",
        );
      if (s.provider !== old.provider) {
        const prior = old.ohlcv?.find((r) => r.date === old.metadata!.markDate),
          next = s.ohlcv?.find((r) => r.date === old.metadata!.markDate);
        if (
          !prior ||
          !next ||
          Math.abs(prior.close - next.close) >
            Math.max(0.02, prior.close * 0.001)
        )
          throw Error(
            "Paper valuation suspended: comparable overlapping raw marks unavailable",
          );
      }
    }
  }
}
