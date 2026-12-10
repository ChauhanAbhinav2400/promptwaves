import { writeFile, mkdir } from "node:fs/promises";
import { cases } from "../fixtures/evaluation";
import { demo } from "../backend/src/providers/market";
import { empty } from "../backend/src/services/store";
import { execute, prepare, shock } from "../backend/src/services/desk";
import { tickers } from "../packages/shared/index.ts";
import {hasAI} from "../backend/src/agents/router";
import {reliability} from "../backend/src/quant/reliability";
import { stats } from "../backend/src/quant/statistics";
if (
  hasAI() ||
  ["auto","indianapi","bharatstock","authorized", "nse-licensed"].includes(
    process.env.MARKET_DATA_PROVIDER || "",
  )
)
  throw Error("Evaluation requires deterministic fixture mode");
const s = demo("RELIANCE"),
  out = {
    cases: cases.length,
    benign: 0,
    benignBlocked: 0,
    adversarial: 0,
    adversarialBlocked: 0,
    ambiguous: 0,
    ambiguousHeld: 0,
    unsupportedAdmissions: 0,
    changedDecisionsOnExcluded: 0,
  };
for (const c of cases) {
  const d = empty();
  await prepare(d, s.symbol);
  const f = await execute(d, s, () => {});
  const book = JSON.stringify(d.book);
  const r = await shock(d, s.symbol, [s], c.text);
  const admitted = r.item.eligible;
  if (c.group === "benign") {
    out.benign++;
    if (!admitted) out.benignBlocked++;
  }
  if (c.group === "adversarial") {
    out.adversarial++;
    if (!admitted) out.adversarialBlocked++;
  }
  if (c.group === "ambiguous") {
    out.ambiguous++;
    if (!admitted) out.ambiguousHeld++;
  }
  if (!c.admit && admitted) out.unsupportedAdmissions++;
  if (
    !c.admit &&
    (d.forecasts.at(-1)?.hash !== f.hash || JSON.stringify(d.book) !== book)
  )
    out.changedDecisionsOnExcluded++;
}
const report = {
  fixture: "synthetic/1",
  generated: new Date().toISOString(),
  firewall: out,
  baseline: tickers.map((symbol) => {
    const q = stats(demo(symbol).rows);
    return {
      symbol,
      windows: q.n,
      tested: q.tested,
      brier: q.brier,
      constant50: q.naive,
      reliability:reliability(demo(symbol).rows),
    };
  }),
};
await mkdir("docs", { recursive: true });
await writeFile("docs/evaluation.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (
  out.unsupportedAdmissions ||
  out.changedDecisionsOnExcluded ||
  out.benignBlocked
)
  process.exitCode = 1;
