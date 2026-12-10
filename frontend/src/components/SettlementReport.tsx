import { Section, Empty } from "./ui";
import type { View } from "../features/api";
import { pct } from "../features/api";
export function SettlementReport({ d }: { d: View }) {
  const outcomes = d.desk.settlements.flatMap((s) => {
    const f = d.desk.forecasts.find((x) => x.id === s.id);
    return f ? [{ ...s, f }] : [];
  });
  const scored = outcomes.filter(({ f }) => f.symbol === d.symbol);
  if (!scored.length)
    return (
      <Section title="Settled performance">
        <Empty>
          No settled forecasts for {d.symbol} yet. A record becomes scoreable
          after 20 subsequent aligned market sessions.
        </Empty>
      </Section>
    );
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const buckets = Array.from({ length: 5 }, (_, i) => {
    const items = scored.filter(
      (x) => Math.min(4, Math.floor(x.f.probability * 5)) === i,
    );
    return {
      label: i * 20 + "–" + (i + 1) * 20 + "%",
      n: items.length,
      p: items.length ? mean(items.map((x) => x.f.probability)) : 0,
      observed: items.length ? mean(items.map((x) => Number(x.win))) : 0,
    };
  });
  const enough =
    scored.length >= 30 && buckets.filter((b) => b.n >= 5).length >= 2;
  return (
    <Section title="Settled performance">
      <div className="content">
        <p>
          {scored.length} scored commitments for {d.symbol} · directional
          accuracy{" "}
          {pct(
            mean(scored.map((x) => Number(x.f.probability >= 0.5 === x.win))),
          )}
          .
        </p>
        <p>
          Mean Brier score {mean(scored.map((x) => x.brier)).toFixed(4)} ·
          historical baseline{" "}
          {mean(scored.map((x) => x.baselineBrier)).toFixed(4)} · constant 50%
          baseline 0.2500.
        </p>
        {enough ? (
          <>
            <h3>Reliability by forecast range</h3>
            {buckets
              .filter((b) => b.n >= 5)
              .map((b) => (
                <div className="exposure" key={b.label}>
                  <small>
                    {b.label} · {b.n} commitments · mean estimate {pct(b.p)} ·
                    observed {pct(b.observed)}
                  </small>
                  <progress value={b.observed} max={1} />
                </div>
              ))}
          </>
        ) : (
          <small>
            Reliability groups appear after 30 settlements and two probability
            ranges with five observations each. Forecast versions can share the
            same outcome window.
          </small>
        )}
      </div>
    </Section>
  );
}
