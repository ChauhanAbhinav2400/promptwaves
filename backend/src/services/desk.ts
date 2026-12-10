import type {
  Desk,
  Evidence,
  Snapshot,
  SymbolId,
} from "../../../packages/shared/index.ts";
import { admit, review, seedEvidence } from "../evidence/firewall";
import { snapshot, watchlist, providerMode } from "../providers/market";
import { validateSnapshot } from "../providers/market-router";
import {
  chain,
  inputs,
  research,
  snapshotId,
  ResearchAbstentionError,
} from "../forecasting/ledger";
import { value, limits, type Prices } from "../portfolio/risk";
import { comparableMarks } from "../portfolio/marks";
import { tickers, companies } from "../../../packages/shared/index.ts";
import { verifyClaims } from "../evidence/claims";
import { hasAI } from "../agents/router";
import { semantic, modelName } from "../agents/court";
import { investigate } from "../providers/investigation";
import { researchContext } from "../providers/research-context";
import { officialReleases } from "../providers/official-releases";
import { randomUUID } from "node:crypto";
export function insert(d: Desk, ev: Evidence[]) {
  for (const e of ev)
    if (!d.evidence.some((x) => x.id === e.id)) d.evidence.push(e);
}
export function permittedPinnedSnapshot(
  d: Desk,
  symbol: SymbolId,
): Snapshot | undefined {
  const previous = d.forecasts.findLast((f) => f.symbol === symbol);
  const pinned = previous?.snapshotId
    ? d.snapshots?.[previous.snapshotId]
    : undefined;
  if (
    !pinned ||
    pinned.mode !== "Authorized" ||
    providerMode() !== "Authorized"
  )
    return;
  const mode = (process.env.MARKET_DATA_PROVIDER || "auto").toLowerCase();
  const order = (
    process.env.MARKET_DATA_PROVIDER_ORDER || "bharatstock,indianapi"
  )
    .split(",")
    .map((value) => value.trim().toLowerCase());
  const provider = pinned.provider.toLowerCase();
  const enabled = provider.includes("bharatstock")
    ? ["auto", "bharatstock"].includes(mode) &&
      order.includes("bharatstock") &&
      !!(process.env.BHARATSTOCK_API_KEY || process.env.BHARATSTOCK_KEY) &&
      process.env.BHARATSTOCK_USAGE_CONFIRMED === "true"
    : provider.includes("indianapi")
      ? ["auto", "indianapi"].includes(mode) &&
        order.includes("indianapi") &&
        !!(process.env.INDIAN_API_KEY || process.env.INDIAN_API_API_KEY) &&
        process.env.INDIAN_API_USAGE_CONFIRMED === "true"
      : provider.includes("nse")
        ? mode === "nse-licensed" &&
          process.env.NSE_LICENSE_CONFIRMED === "true"
        : mode === "authorized" && !!process.env.AUTHORIZED_FEED_URL;
  if (!enabled) return;
  try {
    return validateSnapshot(pinned, symbol);
  } catch {
    return;
  }
}
async function snapshotOrPinned(d: Desk, symbol: SymbolId) {
  try {
    return { snapshot: await snapshot(symbol), fallback: false };
  } catch (error) {
    const pinned = permittedPinnedSnapshot(d, symbol);
    if (!pinned) throw error;
    return { snapshot: structuredClone(pinned), fallback: true };
  }
}
export async function prepare(d: Desk, symbol: SymbolId) {
  const s = await snapshot(symbol);
  if (s.rows.length < 21)
    throw Error("Abstained · fewer than 21 aligned closes");
  if (s.mode === "Authorized" && s.provider.startsWith("BharatStock")) {
    const context = await researchContext(symbol);
    s.documents = [
      ...new Map(
        [...s.documents, ...context.documents].map((doc) => [
          doc.ref + "|" + doc.fact.key,
          doc,
        ]),
      ).values(),
    ];
  }
  const previous = d.forecasts.findLast((f) => f.symbol === symbol);
  const pinned = previous?.snapshotId
    ? d.snapshots?.[previous.snapshotId]
    : undefined;
  if (pinned && pinned.mode === s.mode) {
    s.releases = [
      ...new Map(
        [...s.releases, ...pinned.releases].map((doc) => [admit(doc).id, doc]),
      ).values(),
    ];
  }
  const records = seedEvidence(s);
  for (const e of records) {
    if (
      !d.evidence.some((x) => x.id === e.id) &&
      e.eligible &&
      hasAI() &&
      !["Price series", "Calculated metric"].includes(e.source)
    ) {
      let flags: string[];
      try {
        flags = await semantic(e.passage);
      } catch {
        flags = ["Semantic reviewer unavailable"];
      }
      if (flags.length) {
        e.status = "QUARANTINED";
        e.eligible = false;
        e.reasons = flags;
        e.transitions = e.transitions.filter(
          (t) => !["ELIGIBLE_FOR_RESEARCH", "VERIFIED"].includes(t.state),
        );
        e.transitions.push({
          state: e.status,
          at: new Date().toISOString(),
          reason: flags.join(". "),
          policy: "admission/1",
        });
      }
    }
  }
  insert(d, records);
  return s;
}
export async function currentPrices(d?: Desk, required?: SymbolId) {
  if (d) {
    const held = tickers.filter(
      (symbol) =>
        d.book.trades
          .filter((t) => t.symbol === symbol)
          .reduce((n, t) => n + t.qty, 0) > 0,
    );
    const snapshots = await Promise.all(
      [...new Set([...held, ...(required ? [required] : [])])].map((s) =>
        snapshotOrPinned(d, s).then((result) => result.snapshot),
      ),
    );
    comparableMarks(d, snapshots);
    return Object.fromEntries(
      snapshots.map((s) => [
        s.symbol,
        s.metadata?.mark ?? s.rows.at(-1)!.close,
      ]),
    ) as Prices;
  }
  return Object.fromEntries(
    (await watchlist()).map((x) => [x.symbol, x.price]),
  ) as Prices;
}
export function active(d: Desk, s: Snapshot) {
  const allowed = new Set(
    [...seedEvidence(s), ...s.releases.map((x) => admit(x))].map((e) => e.id),
  );
  return d.evidence.filter((e) => allowed.has(e.id) && e.eligible && e.fact);
}
export async function execute(
  d: Desk,
  s: Snapshot,
  progress: (s: string) => void,
  runId?: string,
) {
  // Retain prior source versions in the vault, but give analysts only the pinned current source set.
  d.hearings ??= [];
  const context = { ...d, evidence: active(d, s) };
  d.snapshots ??= {};
  d.snapshots[snapshotId(s)] = s;
  try {
    return await research(context, s, progress, runId);
  } catch (error) {
    if (!(error instanceof ResearchAbstentionError)) throw error;
    d.hearings ??= [];
    d.hearings.push(error.hearing);
    progress(
      "Verified research saved · Judge abstained · " +
        error.hearing.abstention?.code,
    );
    throw error;
  }
}
export async function shock(
  d: Desk,
  scope: SymbolId | "MARKET",
  ss: Snapshot[],
  raw: string,
  flags: string[] = [],
) {
  let add: string[] = [];
  try {
    add = await semantic(raw);
  } catch {
    add = ["Semantic reviewer unavailable · held for review"];
  }
  const investigation =
    ss.some((s) => s.mode === "Authorized") || hasAI()
      ? await investigate(raw, scope)
      : null;
  const verified = investigation
    ? await verifyClaims(raw, scope, investigation, [...flags, ...add])
    : null;
  if (investigation && ss.some((s) => s.mode === "Authorized")) {
    const releases = [
        ...officialReleases(investigation, scope),
        ...(verified?.releases || []),
      ],
      validated: typeof releases = [];
    for (const doc of releases) {
      try {
        if (!(await semantic(doc.passage)).length) validated.push(doc);
      } catch {
        /* Closed on semantic failure. */
      }
    }
    ss = ss.map((s) => ({
      ...s,
      releases: [
        ...s.releases,
        ...validated.filter((d) => d.symbol === s.symbol),
      ],
    }));
  }
  const reviewed = review(raw, scope, ss, d.evidence, [...flags, ...add]),
    prices = await currentPrices(d),
    nav = value(d.book, prices).nav;
  if (verified) reviewed.item.claims = verified.verdicts;
  if (
    verified?.releases.length &&
    !flags.length &&
    !add.length &&
    ss.some((s) => s.mode === "Authorized")
  )
    reviewed.admitted.push(
      ...verified.releases
        .filter((doc) =>
          ss.some((s) => s.releases.some((v) => admit(v).id === admit(doc).id)),
        )
        .map((d) => admit(d))
        .filter((e) => e.eligible),
    );
  if (investigation) {
    reviewed.item.attempts.push(...investigation.attempts);
    reviewed.item.investigation = {
      verification: reviewed.admitted.length
        ? "VERIFIED"
        : investigation.verification,
      documents: investigation.documents,
    };
    reviewed.item.reasons.push(
      reviewed.admitted.length
        ? "Independent original-source evidence admitted. Submission screening remains separate."
        : "UNVERIFIED · independent source search did not establish a validated financial assertion",
    );
  }
  const before = ss.map((fresh) => {
    const old = d.forecasts.findLast((f) => f.symbol === fresh.symbol);
    const pinned = old?.snapshotId ? d.snapshots?.[old.snapshotId] : undefined;
    const s = pinned ?? fresh;
    const additions = reviewed.admitted
      .filter((e) => e.symbol === s.symbol)
      .flatMap((e) =>
        [...fresh.documents, ...fresh.releases].filter(
          (x) => admit(x).id === e.id,
        ),
      );
    const refs = new Map(
      [...s.releases, ...additions].map((doc) => [admit(doc).id, doc]),
    );
    return {
      s: { ...s, releases: [...refs.values()] },
      fp: old?.fingerprint ?? inputs(s, active(d, s)),
      old,
    };
  });
  insert(d, [reviewed.item, ...reviewed.admitted]);
  const results = [];
  for (const { s, fp, old } of before) {
    const hasNewSource = reviewed.admitted.some((e) => e.symbol === s.symbol);
    const after = hasNewSource ? inputs(s, active(d, s)) : fp,
      changed = after !== fp;
    let f = old,
      issue = "";
    if (changed)
      try {
        f = await execute(d, s, () => {});
      } catch (e) {
        issue =
          "Source recorded. Reanalysis did not commit: " + (e as Error).message;
      }
    const item = {
      id: randomUUID(),
      at: new Date().toISOString(),
      symbol: s.symbol,
      evidence: reviewed.item.id,
      before: fp,
      after,
      oldProbability: old?.probability ?? null,
      newProbability: f?.probability ?? null,
      oldHash: old?.hash ?? "",
      newHash: f?.hash ?? "",
      oldVersion: old?.version,
      newVersion: f?.version,
      beforeNav: nav,
      afterNav: nav,
      message:
        issue ||
        (changed
          ? "Independent source admitted. Research reran against the same price snapshot."
          : reviewed.item.status === "VERIFIED"
            ? "The source was already counted. Commitment preserved."
            : "The decision inputs are identical. The submitted item is excluded."),
    };
    d.shocks.push(item);
    results.push(item);
  }
  return { item: reviewed.item, results };
}
export async function view(d: Desk, symbol: SymbolId) {
  const resolved = await snapshotOrPinned(d, symbol),
    s = resolved.snapshot,
    w = resolved.fallback
      ? [
          {
            symbol,
            name: companies[symbol].name,
            sector: companies[symbol].sector,
            price: s.metadata?.mark ?? s.rows.at(-1)!.close,
            change:
              s.rows.length > 1
                ? (s.rows.at(-1)!.close / s.rows.at(-2)!.close - 1) * 100
                : 0,
            series: s.rows.slice(-30).map((row) => row.close),
            date: s.rows.at(-1)!.date,
            ref: s.ref,
            provider: s.provider,
          },
        ]
      : await watchlist(symbol),
    prices = await currentPrices(d, symbol);
  const forecasts = d.forecasts,
    claims = forecasts.flatMap((f) => f.arguments.map((a) => ({ a, f })));
  const valid = claims.filter(({ a, f }) => {
    const e = d.evidence.find((x) => x.id === a.evidenceId);
    return (
      e?.eligible &&
      e.passage === a.observation &&
      e.published <= f.cutoff &&
      e.retrieved <= f.cutoff
    );
  }).length;
  const chartSources = Object.fromEntries(
    [2, 20, 60, 120, 260].map((n) => {
      const start = s.rows.slice(-n)[0],
        last = s.rows.at(-1)!,
        pct = 100 * (last.close / start.close - 1);
      const passage =
        s.symbol +
        " from " +
        start.date +
        " to " +
        last.date +
        " · INR " +
        start.close +
        " → " +
        last.close +
        ". NIFTY 50 " +
        start.benchmark +
        " → " +
        last.benchmark +
        " points.";
      const source = admit({
        title: n === 2 ? "Session change" : "Indexed price comparison",
        ref: s.ref,
        source: "Calculated metric",
        symbol,
        provider: s.provider,
        published: last.date + "T10:00:00.000Z",
        passage,
        fact: {
          key: "relative",
          value: pct,
          unit: "% stock price return",
          period: start.date + " / " + last.date,
          stance: 0,
        },
      });
      return [
        n,
        {
          ...source,
          formula:
            "Company return = 100 × (" +
            last.close +
            " / " +
            start.close +
            " − 1). Indexed series = 100 × close / first close.",
          inputs: [s.ref],
          locator: "Aligned sessions " + start.date + " through " + last.date,
        },
      ];
    }),
  );
  const book = value(d.book, prices);
  const breaches = [
    ...book.holdings
      .filter((h) => h.amount / book.nav > limits.position + 1e-9)
      .map((h) => h.symbol + " position limit"),
    ...Object.entries(book.sectors)
      .filter(([, v]) => v / book.nav > limits.sector + 1e-9)
      .map(([sector]) => sector + " sector limit"),
    ...(book.cash / book.nav < limits.cash - 1e-9 ? ["Cash reserve"] : []),
    ...(book.drawdown >= limits.drawdown ? ["Drawdown circuit breaker"] : []),
  ];
  return {
    symbol,
    limits,
    breaches,
    analysts: modelName(),
    chartSources,
    mode: s.mode,
    provider: s.provider,
    marketSnapshotFallback: resolved.fallback,
    watchlist: w,
    rows: s.rows,
    ref: s.ref,
    desk: { ...d, snapshots: undefined },
    book,
    integrity: {
      chain: chain(forecasts),
      claims: claims.length,
      valid,
      rejected: forecasts.reduce((a, f) => a + f.rejected, 0),
      quarantined: d.evidence.filter((e) => e.status === "QUARANTINED").length,
    },
    training: s.mode === "Synthetic" ? s.releases.map((x) => x.passage) : [],
  };
}
export type DeskView = Awaited<ReturnType<typeof view>>;
