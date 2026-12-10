import express from "express";
import { contexts } from "../services/context";
import { investigate, documentText } from "../providers/investigation";
import { verifyClaims } from "../evidence/claims";
import { semantic } from "../agents/court";
import { review, clean, indicators } from "../evidence/firewall";
import { hasAI, routingEvents, researchRun } from "../agents/router";
import { indianData,marketRequests } from "../providers/commercial";
import { comparableMarks } from "../portfolio/marks";
import { aiRouter } from "../agents/adapters";
import { catalog, isOfficialDocument } from "../providers/catalog";
import { readiness } from "../services/readiness";
import { translateBriefing } from "../agents/translation";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import {
  randomBytes,
  randomUUID,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { z } from "zod";
import {
  symbolSchema,
  tickers,
  type Evidence,
} from "../../../packages/shared/index.ts";
import {
  execute,
  prepare,
  view,
  shock,
  currentPrices,
  active,
} from "../services/desk";
import { readDesk, transaction } from "../services/store";
import { providerMode, snapshot, watchlist } from "../providers/market";
import { market, marketField } from "../providers/provider";
import { bulletin, discover, nseUrls } from "../providers/external";
import { allocate, stress, value } from "../portfolio/risk";
import { inputs, settle, chain, ResearchAbstentionError } from "../forecasting/ledger";
import { parsePdf, fetchDocument } from "../security/documents";
const textInput = z
  .object({
    symbol: z.union([symbolSchema, z.literal("MARKET")]),
    text: z.string().trim().min(1).max(24000),
  })
  .strict();
const typedSymbol = z.object({ symbol: symbolSchema }).strict();
type Run = {
  owner: string;
  id: string;
  state: "running" | "completed" | "failed";
  events: { step: string; at: string; details?: unknown }[];
  error?: string;
  result?: unknown;
};
export function createApp() {
  if (
    process.env.NODE_ENV === "production" &&
    hasAI() &&
    !process.env.JUDGE_ACCESS_CODE
  )
    throw Error(
      "Set JUDGE_ACCESS_CODE before exposing paid inference in production",
    );
  const app = express(),
    router = express.Router(),
    runs = new Map<string, Run>();
  let busy = 0;
  app.disable("x-powered-by");
  // Render terminates public traffic at its proxy. Trust only the immediate
  // hop, not arbitrary client-prepended X-Forwarded-For entries. Local default
  // remains false; do not claim knowledge of an undocumented deeper hop count.
  app.set("trust proxy", process.env.RENDER === "true" ? 1 : false);
  app.use((_q,_r,next)=>researchRun.run(randomUUID(),next));
  app.use((q, _r, next) => {
    const c = q.headers["x-research-context"];
    contexts.run(
      c === "synthetic"
        ? "synthetic"
        : c === "evidence"
          ? "evidence"
          : "market",
      next,
    );
  });
  app.use(
    helmet({
      contentSecurityPolicy:
        process.env.NODE_ENV === "production"
          ? {
              directives: {
                "script-src": ["'self'"],
                "connect-src": ["'self'"],
                "upgrade-insecure-requests": null,
              },
            }
          : false,
    }),
  );
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Request limit reached" },
    }),
  );
  router.get("/health", (_q, r) =>
    r.json({ service: "SignalCourt", mode: providerMode(), status: "ok", revision: process.env.RENDER_GIT_COMMIT || "local", contract:"evidence-id-v3" }),
  );
  router.use((q, r, next) => {
    if (q.method !== "GET" && q.headers.origin) {
      try {
        if (new URL(q.headers.origin).host !== q.headers.host) {
          r.status(403).json({ error: "Origin mismatch" });
          return;
        }
      } catch {
        r.sendStatus(403);
        return;
      }
    }
    const id =
      q.headers.cookie?.match(/(?:^|; )sc=([0-9a-f]{64})(?:;|$)/)?.[1] ??
      randomBytes(32).toString("hex");
    r.locals.id = id;
    r.cookie("sc", id, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE === "true",
      maxAge: 86400000 * 7,
    });
    r.set("Cache-Control", "no-store");
    if (providerMode() === "Authorized" || process.env.JUDGE_ACCESS_CODE) {
      const key = process.env.JUDGE_ACCESS_CODE || "",
        incoming = String(q.headers["x-judge-code"] || "");
      const h = (v: string) => createHash("sha256").update(v).digest();
      if (!key || !timingSafeEqual(h(key), h(incoming))) {
        r.status(401).json({ error: "Judge access code required" });
        return;
      }
    }
    next();
  });
  router.use(express.json({ limit: "105kb" }));
  router.get("/session", (_q, r) => r.json({ authenticated: true }));
  router.use((q, r, next) => {
    if (
      contexts.getStore() === "evidence" &&
      /^\/(research|shocks|documents|portfolio|settle)(\/|$)/.test(q.path)
    ) {
      r.status(409).json({
        error:
          "Evidence investigation context cannot create forecasts or value a portfolio",
      });
      return;
    }
    next();
  });
  const limited = rateLimit({
    windowMs: 60000,
    limit: 18,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Research limit reached. Retry in one minute." },
  });
  router.post("/readiness", limited, async (_q, r) =>
    r.json(await readiness(r.locals.id)),
  );
  router.post("/briefing/:id/hindi", limited, async (q, r) => {
    const d = await readDesk(r.locals.id),
      f = d.forecasts.find((f) => f.id === q.params.id);
    if (!f) {
      r.status(404).json({ error: "Forecast unavailable" });
      return;
    }
    const text =
      f.symbol +
      " has an estimated " +
      (100 * f.probability).toFixed(1) +
      "% chance to outperform NIFTY 50 over 20 trading sessions. Forecasts are uncertain. " +
      f.invalidation +
      " Evidence " +
      f.ids.join(" ") +
      ".";
    r.json(await translateBriefing(text));
  });
  router.get("/desk/:symbol", async (q, r) => {
    const state = await view(
      await readDesk(r.locals.id),
      symbolSchema.parse(q.params.symbol),
    );
    if (state.book.peak > state.desk.book.peak)
      await transaction(r.locals.id, async (d) => {
        d.book.peak = Math.max(d.book.peak, state.book.peak);
      });
    r.json(state);
  });
  router.get("/watchlist", async (_q, r) => r.json(await watchlist()));
  router.get("/market/:symbol/:field", async (q, r) => {
    const field = z
        .enum([
          "quote",
          "history",
          "benchmark",
          "corporate-actions",
          "fundamentals",
          "source",
        ])
        .parse(q.params.field),
      s = await market.getSnapshot(symbolSchema.parse(q.params.symbol));
    r.json({ meta: market.getSource(s), data: marketField(s, field) });
  });
  router.get("/market/:symbol", async (q, r) => {
    const s = await snapshot(symbolSchema.parse(q.params.symbol));
    r.json({
      symbol: s.symbol,
      provider: s.provider,
      mode: s.mode,
      ref: s.ref,
      retrieved: s.retrieved,
      rows: s.rows,
    });
  });
  router.get("/providers/indianapi/:symbol", limited, async (q, r) => {
    if (process.env.INDIAN_API_USAGE_CONFIRMED !== "true")
      throw Error("IndianAPI usage permission required");
    const symbol = symbolSchema.parse(q.params.symbol),
      d = await indianData(symbol);
    r.json({
      symbol,
      company: d.identity.companyName,
      isin: d.identity.companyProfile.isInId,
      exchange: "NSE",
      price: d.identity.currentPrice.NSE,
      industry: d.identity.industry,
      historySessions: d.history.length,
      lastHistoryDate: d.history.at(-1)?.[0],
      retrieved: new Date().toISOString(),
      provider: "IndianAPI",
      priceKind: "Provider-reported latest price; intraday delay unverified",
      capability: d.capability,
    });
  });
  router.get("/providers/routing", (_q, r) =>
    r.json({ health: aiRouter.health(), events: routingEvents,marketRequests }),
  );
  router.get("/providers/catalog", (_q, r) => r.json(catalog));
  router.get("/evidence", async (_q, r) =>
    r.json((await readDesk(r.locals.id)).evidence),
  );
  router.get("/forecasts/:id/snapshot", async (q, r) => {
    const d = await readDesk(r.locals.id),
      f = d.forecasts.find((x) => x.id === q.params.id);
    if (!f?.snapshotId || !d.snapshots?.[f.snapshotId]) {
      r.status(404).json({ error: "Pinned snapshot unavailable" });
      return;
    }
    r.json(d.snapshots[f.snapshotId]);
  });
  router.get("/forecasts", async (_q, r) =>
    r.json((await readDesk(r.locals.id)).forecasts),
  );
  router.get("/portfolio", async (_q, r) => {
    const d = await readDesk(r.locals.id);
    r.json(value(d.book, await currentPrices(d)));
  });
  router.get("/integrity", async (_q, r) =>
    r.json({ chain: chain((await readDesk(r.locals.id)).forecasts) }),
  );
  router.use((_q, _r, next) => {
    for (const [k, v] of runs)
      if (
        v.state !== "running" &&
        Date.now() - Date.parse(v.events[0]?.at || "") > 600000
      )
        runs.delete(k);
    next();
  });
  const beginInvestigation: express.RequestHandler = (q, r) => {
    const b = textInput.parse(q.body),
      owner = r.locals.id;
    if (
      busy >= 4 ||
      [...runs.values()].some((v) => v.owner === owner && v.state === "running")
    ) {
      r.status(429).json({ error: "Investigation capacity in use" });
      return;
    }
    const run: Run = { owner, id: researchRun.getStore() || randomUUID(), state: "running", events: [] };
    runs.set(run.id, run);
    busy++;
    const emit = (step: string, details?: unknown) =>
      run.events.push({ step, at: new Date().toISOString(), ...(details ? { details } : {}) });
    emit("Received item");
    void (async () => {
      let raw = b.text;
      const flags: string[] = [];
      emit("Security screening");
      try {
        flags.push(...(await semantic(raw)));
      } catch {
        flags.push("Semantic reviewer unavailable");
      }
      emit("Searching official sources and retrieving original documents");
      const result = await investigate(raw, b.symbol);
      if (/^https:\/\//.test(raw)) {
        const original = result.documents.find((d) => d.url === raw.trim());
        if (original) raw = original.text;
        else flags.push("Submitted original document unavailable");
      }
      emit("Extracting atomic claims and checking exact passages");
      const verified = await verifyClaims(raw, b.symbol, result, flags);
      await transaction(owner, async (d) => {
        const item = review(raw, b.symbol, [], d.evidence, flags).item;
        item.investigation = {
          verification: verified.status,
          documents: result.documents,
        };
        item.claims = verified.verdicts;
        item.attempts.push(...result.attempts);
        d.evidence.push(item);
      });
      run.result = {
        status: verified.status,
        detail: verified.detail,
        attempts: result.attempts,
        claims: verified.verdicts,
      };
      emit("Investigation recorded; no portfolio or probability changed");
      run.state = "completed";
    })()
      .catch(() => {
        run.state = "failed";
        run.error = "Investigation failed; existing commitments preserved";
      })
      .finally(() => {
        busy--;
      });
    r.status(202).json({ id: run.id });
  };
  router.post("/investigations", limited, beginInvestigation);
  router.post(
    "/investigations/documents/:symbol",
    limited,
    express.raw({ type: "application/pdf", limit: "2mb" }),
    async (q, r, next) => {
      if (!Buffer.isBuffer(q.body)) {
        r.status(415).json({ error: "PDF required" });
        return;
      }
      q.body = {
        symbol: textInput.shape.symbol.parse(q.params.symbol),
        text: await parsePdf(q.body),
      };
      beginInvestigation(q, r, next);
    },
  );
  router.post("/research", limited, (q, r) => {
    const { symbol } = typedSymbol.parse(q.body),
      owner = r.locals.id;
    for (const [k, v] of runs)
      if (
        v.state !== "running" &&
        Date.now() - Date.parse(v.events[0].at) > 600000
      )
        runs.delete(k);
    if (
      busy >= 4 ||
      [...runs.values()].some((v) => v.owner === owner && v.state === "running")
    ) {
      r.status(429).json({ error: "Research capacity in use" });
      return;
    }
    const run: Run = { id: researchRun.getStore() || randomUUID(), owner, state: "running", events: [] };
    runs.set(run.id, run);
    busy++;
    const emit = (step: string, details?: unknown) =>
      run.events.push({ step, at: new Date().toISOString(), ...(details ? { details } : {}) });
    emit("Snapshot requested");
    void transaction(owner, async (d) => {
      const s = await prepare(d, symbol);
      emit("Evidence registry verified");
      try {
        const forecast = await execute(d, s, emit, run.id);
        run.result = { status: "committed", researchRunId: run.id, forecastId: forecast.id };
      } catch (error) {
        if (!(error instanceof ResearchAbstentionError)) throw error;
        const hearing = error.hearing;
        run.result = { status: "abstained", researchRunId: run.id, hearingId: hearing.id, coverage: hearing.coverage, abstention: hearing.abstention };
        emit("Research completed · forecast not committed", { researchRunId: run.id, coverage: hearing.coverage, abstention: hearing.abstention });
      }
    })
      .then(() => {
        run.state = "completed";
      })
      .catch((e) => {
        run.state = "failed";
        run.error = e.message;
      })
      .finally(() => {
        busy--;
      });
    r.status(202).json({ id: run.id });
  });
  router.get("/runs/:id{/:stream}", (q, r) => {
    const run = runs.get(q.params.id);
    if (!run || run.owner !== r.locals.id) {
      r.sendStatus(404);
      return;
    }
    const frame = () => ({
      id: run.id,
      state: run.state,
      events: run.events,
      error: run.error,
      result: run.result,
    });
    if (q.params.stream !== "events") {
      r.json(frame());
      return;
    }
    r.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    r.flushHeaders();
    let sent = "";
    const send = () => {
      const data = JSON.stringify(frame());
      if (data !== sent) {
        r.write("data: " + data + "\n\n");
        sent = data;
      }
      if (run.state !== "running") r.end();
    };
    const timer = setInterval(send, 120);
    r.on("close", () => clearInterval(timer));
    send();
  });
  router.post("/shocks", limited, async (q, r) => {
    const b = textInput.parse(q.body);
    await submit(b.symbol, b.text, r, [], undefined, q.query.async === "true");
  });
  async function submit(
    scope: z.infer<typeof textInput>["symbol"],
    raw: string,
    r: express.Response,
    flags: string[] = [],
    intake?: Evidence["intake"],
    background = false,
  ) {
    if (busy >= 4) {
      r.status(429).json({ error: "Review capacity in use" });
      return;
    }
    busy++;
    const run: Run | undefined = background
      ? {
          owner: r.locals.id,
          id: researchRun.getStore() || randomUUID(),
          state: "running",
          events: [
            {
              step: "Screening event and preparing independent investigation",
              at: new Date().toISOString(),
            },
          ],
        }
      : undefined;
    if (run) {
      runs.set(run.id, run);
      r.status(202).json({ id: run.id });
    }
    const work = async () => {
      try {
        const result = await transaction(r.locals.id, async (d) => {
          const ss = await Promise.all(
            (scope === "MARKET" ? tickers : [scope]).map((s) => prepare(d, s)),
          );
          if (/^https?:\/\/\S+$/i.test(raw)) {
            intake = { kind: "URL", ref: raw };
            try {
              const fetched = await fetchDocument(raw, [
                ...ss.flatMap((s) =>
                  [...s.documents, ...s.releases].map((e) => e.ref),
                ),
                ...(isOfficialDocument(raw) ? [raw] : []),
              ]);
              raw = fetched.pdf
                ? await parsePdf(fetched.data)
                : documentText(fetched.data.toString("utf8"));
              flags.push(...indicators(raw));
              raw = clean(raw);
              if (raw.length > 24000) throw Error("Text limit exceeded");
              raw = raw.slice(0, 23000) + "\nSource: " + intake.ref;
            } catch {
              flags.push(
                "URL outside source registry or failed safe retrieval",
              );
            }
          }
          const result = await shock(d, scope, ss, raw.slice(0, 24000), flags);
          if (intake) result.item.intake = intake;
          return result;
        });
        if (run) {
          run.result = result;
          run.state = "completed";
          run.events.push({
            step: "Review recorded; commitment consequences evaluated",
            at: new Date().toISOString(),
          });
        } else r.json(result);
      } finally {
        busy--;
      }
    };
    if (run)
      void work().catch(() => {
        run.state = "failed";
        run.error = "Event review failed; previous commitments preserved";
      });
    else await work();
  }
  router.post(
    "/documents/:symbol",
    limited,
    express.raw({ type: "application/pdf", limit: "2mb" }),
    async (q, r) => {
      const scope = textInput.shape.symbol.parse(q.params.symbol);
      if (!Buffer.isBuffer(q.body)) {
        r.status(415).json({ error: "PDF content type required" });
        return;
      }
      const intake: Evidence["intake"] = {
        kind: "PDF",
        sha256: createHash("sha256").update(q.body).digest("hex"),
        bytes: q.body.length,
      };
      let text = "";
      try {
        text = await parsePdf(q.body);
      } catch (e) {
        await submit(
          scope,
          "PDF intake failed",
          r,
          ["Rejected document: " + (e as Error).message],
          intake,
        );
        return;
      }
      await submit(scope, text, r, [], intake, q.query.async === "true");
    },
  );
  router.post("/portfolio/allocate", limited, async (q, r) => {
    const b = typedSymbol
      .extend({
        target: z.union([z.literal("auto"), z.number().min(0).max(1)]),
      })
      .strict()
      .parse(q.body);
    r.json(
      await transaction(r.locals.id, async (d) => {
        const s = await prepare(d, b.symbol),
          f = d.forecasts.findLast((x) => x.symbol === b.symbol);
        if (!f) throw Error("Run research before allocating");
        const prices = await currentPrices(d, b.symbol),
          fresh =
            f.fingerprint === inputs(s, active(d, s)) &&
            (s.mode === "Synthetic" ||
              Date.now() - Date.parse(f.marketDate) < 5 * 86400000);
        return { message: allocate(d.book, prices, f, b.target, fresh) };
      }),
    );
  });
  router.post("/portfolio/stress", async (q, r) => {
    const b = z
      .object({
        scope: z.enum(["market", "sector", "company", "rates"]),
        target: z.string().max(40),
        shock: z.number().min(-0.95).max(1),
      })
      .strict()
      .parse(q.body);
    const d = await readDesk(r.locals.id);
    r.json(stress(d.book, await currentPrices(d), b.scope, b.target, b.shock));
  });
  router.post("/settle", async (q, r) => {
    const { symbol } = typedSymbol.parse(q.body);
    r.json(
      await transaction(r.locals.id, async (d) => {
        const s = await snapshot(symbol);
        comparableMarks(d, [s]);
        return settle(d, s);
      }),
    );
  });
  router.get("/evaluation", async (_q, r) => {
    const { readFile } = await import("node:fs/promises");
    try {
      r.json(JSON.parse(await readFile("docs/evaluation.json", "utf8")));
    } catch {
      r.status(404).json({
        error: "Run the fixture evaluation to generate the local report",
      });
    }
  });
  router.get("/providers/rss", limited, async (_q, r) =>
    r.json(await bulletin()),
  );
  router.get("/providers/discover", limited, async (_q, r) =>
    r.json(
      await Promise.all(
        nseUrls.map(async (url) => {
          try {
            return {
              url,
              status: "Connected",
              tools: (await discover(url)).tools.length,
            };
          } catch {
            return { url, status: "Unavailable", tools: 0 };
          }
        }),
      ),
    ),
  );
  app.use("/api", router);
  app.use("/api", (_q, r) =>
    r.status(404).json({ error: "Unknown API route" }),
  );
  app.use(
    (
      e: Error & { status?: number },
      _q: express.Request,
      r: express.Response,
      _next: express.NextFunction,
    ) => {
      const invalid = e instanceof z.ZodError;
      const infrastructure =
        /mongo|mongodb|enotfound|econnrefused|authentication failed/i.test(
          e.name + " " + e.message,
        );
      r.status(infrastructure ? 503 : e.status || 422).json({
        error: infrastructure
          ? "Storage or provider unavailable"
          : invalid
            ? "Invalid request fields"
            : e.message.slice(0, 220),
      });
    },
  );
  return app;
}
