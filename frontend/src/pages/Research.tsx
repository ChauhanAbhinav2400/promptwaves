import { QuantReport } from "../components/QuantReport";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowRight,
  ChevronRight,
  FileCheck2,
  FlaskConical,
  ScanLine,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  companies,
  type Evidence,
  type SymbolId,
} from "../../../packages/shared/index.ts";
import { money, pct, signed, type View } from "../features/api";
import { EvidenceButton, Explain, Section, Spark, Tag } from "../components/ui";
export function Research({
  d,
  select,
  open,
  go,
}: {
  d: View;
  select: (s: SymbolId) => void;
  open: (e: Evidence) => void;
  go: (s: string) => void;
}) {
  const [range, setRange] = useState(60),
    [begin, setBegin] = useState(false),
    s = d.symbol,
    c = companies[s],
    w = d.watchlist.find((x) => x.symbol === s)!,
    f = d.desk.forecasts.findLast((x) => x.symbol === s),
    h = d.desk.hearings?.findLast((x) => x.symbol === s),
    abstained = h?.status === "abstained" && (!f || h.at > f.created);
  const points = d.rows.slice(-range),
    first = points[0],
    rows = points.map((x) => ({
      date: x.date,
      stock: (100 * x.close) / first.close,
      index: (100 * x.benchmark) / first.benchmark,
    })),
    last = rows.at(-1)!;
  const e = d.desk.evidence.filter(
    (e) => e.symbol === s && e.fact && e.eligible,
  );
  const chartEvidence = d.chartSources[range];
  return (
    <>
      <div className="summary-strip">
        <div>
          <span>
            <Activity /> Session close
          </span>
          <strong>{money(w.price)}</strong>
          <button
            className={"inline " + (w.change >= 0 ? "positive" : "negative")}
            onClick={() => open(d.chartSources[2])}
          >
            {signed(w.change)}% <small>vs prior session ↗</small>
          </button>
        </div>
        <div>
          <span>
            <Scale /> Outperformance probability
          </span>
          <strong>{f && !abstained ? pct(f.probability) : abstained ? "Judge abstained" : "Awaiting verdict"}</strong>
          <small>{abstained ? h.abstention?.explanation : "20 sessions vs NIFTY 50"}</small>
        </div>
        <div>
          <span>
            <FileCheck2 /> Research evidence
          </span>
          <strong>
            {e.length}
            <em> records</em>
          </strong>
          <button className="inline link" onClick={() => go("Evidence Vault")}>
            Inspect source passages ↗
          </button>
        </div>
        <div>
          <span>
            <ShieldCheck /> Decision integrity
          </span>
          <strong className="integrity-text">
            {d.integrity.chain ? "Chain intact" : "Check failed"}
          </strong>
          <small>{d.desk.forecasts.length} committed forecasts</small>
        </div>
      </div>
      <div className="desk-grid">
        <Section
          title="Market performance"
          aside={<span className="micro">INDEXED TO 100</span>}
        >
          <div className="chart-head">
            <div>
              <h3>{c.name}</h3>
              <span className="muted">
                {c.sector} <b>·</b> {s}
              </span>
            </div>
            <div className="segments">
              {[20, 60, 120, 260].map((v, i) => (
                <button
                  key={v}
                  className={range === v ? "selected" : ""}
                  onClick={() => setRange(v)}
                >
                  {["1M", "3M", "6M", "1Y"][i]}
                </button>
              ))}
            </div>
          </div>
          <div className="legend">
            <i />
            {s}
            <b className="legend-index" />
            NIFTY 50
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={rows}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a6d68e" stopOpacity=".23" />
                    <stop offset="100%" stopColor="#a6d68e" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#2a363d"
                  strokeDasharray="3 5"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  minTickGap={50}
                  tickFormatter={(v) =>
                    new Date(v + "T12:00Z").toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                    })
                  }
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#99a6ae", fontSize: 10 }}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#99a6ae", fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    background: "#17232a",
                    border: "1px solid #47565d",
                    borderRadius: 6,
                  }}
                  formatter={(v) => Number(v).toFixed(2)}
                />
                <Area
                  type="linear"
                  dataKey="index"
                  name="NIFTY 50"
                  fill="transparent"
                  stroke="#90a4b3"
                  strokeWidth={1.6}
                  strokeDasharray="4 4"
                  isAnimationActive={false}
                />
                <Area
                  type="linear"
                  dataKey="stock"
                  name={s}
                  fill="url(#chart-fill)"
                  stroke="#b6e79a"
                  strokeWidth={2.2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-foot">
            <span>
              Period return{" "}
              <b className={last.stock >= 100 ? "positive" : "negative"}>
                {signed(last.stock - 100)}%
              </b>
            </span>
            <button className="inline" onClick={() => open(chartEvidence)}>
              Source fields ↗
            </button>
          </div>
        </Section>
        <Section
          title="Watchlist"
          aside={<Tag>{d.watchlist.length} symbols</Tag>}
        >
          <div className="wl-head">
            <span>INSTRUMENT</span>
            <span>SESSION Δ</span>
          </div>
          {d.watchlist.map((x) => (
            <button
              key={x.symbol}
              className={"watch-row " + (x.symbol === s ? "active" : "")}
              onClick={() => select(x.symbol)}
            >
              <div>
                <strong>{x.symbol}</strong>
                <small>{x.sector}</small>
              </div>
              <Spark points={x.series} />
              <span className={x.change >= 0 ? "positive" : "negative"}>
                {signed(x.change)}%
              </span>
            </button>
          ))}
        </Section>
      </div>
      <div className="desk-grid">
        <Section
          title="Research verdict"
          aside={
            <div className="segments">
              {["Analyst", "Beginner"].map((x, i) => (
                <button
                  key={x}
                  className={begin === !!i ? "selected" : ""}
                  onClick={() => setBegin(!!i)}
                >
                  {x}
                </button>
              ))}
            </div>
          }
        >
          {begin ? (
            <Explain data={d} symbol={s} open={open} />
          ) : f ? (
            <div className="verdict">
              <Tag tone="green">Committed · v{f.version}</Tag>
              <h3>{f.explanation}</h3>
              <p>
                {f.arguments.at(-1)?.observation}{" "}
                <EvidenceButton
                  e={e.find((x) => x.id === f.arguments.at(-1)?.evidenceId)}
                  open={open}
                />
              </p>
              <small>{f.invalidation}</small>
              <button className="textbtn" onClick={() => go("Agent Court")}>
                Open agent debate <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <div className="verdict awaiting">
              <Scale size={26} />
              <div>
                <h3>Ready for the first hearing</h3>
                <p>
                  Start research to weigh the bull, bear and quantitative cases
                  for {s}.
                </p>
              </div>
            </div>
          )}
        </Section>
        <Section title="Market Shock Arena" aside={<FlaskConical size={17} />}>
          <div className="arena-entry">
            <ScanLine size={27} />
            <p>
              Put a headline, filing or market rumor through the evidence
              firewall.
            </p>
            <button
              className="textbtn"
              onClick={() => go("Market Shock Arena")}
            >
              Submit an event <ChevronRight size={15} />
            </button>
          </div>
        </Section>
      </div>
      <QuantReport d={d} open={open} />
    </>
  );
}
