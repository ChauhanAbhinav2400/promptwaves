import { Section, EvidenceButton } from "./ui";
import { pct, signed, type View } from "../features/api";
import type { Evidence } from "../../../packages/shared/index.ts";
export function QuantReport({
  d,
  open,
}: {
  d: View;
  open: (e: Evidence) => void;
}) {
  const f = d.desk.forecasts.findLast((f) => f.symbol === d.symbol);
  if (!f) return null;
  const q = f.stats,
    rows = [
      ["Reliability-gated baseline", pct(f.baseline), ""],
      ["Judgment adjustment", signed(100 * f.adjustment) + " pp", ""],
      ["Relative momentum", signed(q.relative) + " pp", "relative"],
      ["Realized volatility", q.vol.toFixed(2) + "%", "volatility"],
      ["20-session mean close", "₹" + q.ma20.toFixed(2), "ma20"],
      [
        "50-session mean close",
        q.ma50 === null ? "Insufficient history" : "₹" + q.ma50.toFixed(2),
        "ma50",
      ],
      [
        "Beta against NIFTY 50",
        q.beta?.toFixed(4) ?? "Insufficient variation",
        "beta",
      ],
      ["Maximum sample drawdown", q.dd.toFixed(2) + "%", "drawdown"],
    ];
  return (
    <Section title="Quantitative record">
      <div className="content">
        <dl>
          {rows.map(([name, val, k]) => (
            <div className="dl-row" key={name}>
              <dt>{name}</dt>
              <dd>
                {val}{" "}
                {k ? (
                  <EvidenceButton
                    e={d.desk.evidence.find(
                      (e) =>
                        e.symbol === f.symbol &&
                        e.fact?.key === k &&
                        e.fact.period === f.marketDate,
                    )}
                    open={open}
                  />
                ) : (
                  f.ids.map((id) => (
                    <EvidenceButton
                      key={id}
                      e={d.desk.evidence.find((e) => e.id === id)}
                      open={open}
                    />
                  ))
                )}
              </dd>
            </div>
          ))}
        </dl>
        {f.reliability && (
          <>
            <p>{f.reliability.reason}</p>
            <p>
              {f.reliability.windows} independent windows ·{" "}
              {f.reliability.heldOut} held out · selected {f.reliability.method}
            </p>
            <p>
              Historical frequency {pct(q.base)} → reliability gate{" "}
              {pct(f.baseline)} → bounded evidence adjustment{" "}
              {signed(f.adjustment * 100)} pp
            </p>
          </>
        )}
        <p>
          {q.n} non-overlapping historical windows. The adjustment is capped at
          six percentage points.
        </p>
      </div>
    </Section>
  );
}
