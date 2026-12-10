import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion } from "motion/react";
import {
  BriefcaseBusiness,
  ChevronRight,
  FlaskConical,
  FolderOpen,
  History,
  Layers3,
  LayoutDashboard,
  Menu,
  Play,
  Scale,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import {
  disclosure,
  tickers,
  type Evidence,
  type SymbolId,
} from "../../packages/shared/index.ts";
import { Investigation } from "./components/Investigation";
import { MarketQuote } from "./components/MarketQuote";
import { Readiness } from "./components/Readiness";
import { Drawer } from "./components/ui";
import { Research } from "./pages/Research";
import {
  Arena,
  Court,
  Integrity,
  Ledger,
  Portfolio,
  Vault,
} from "./pages/Workspace";
import { api, sessionHeaders, type View } from "./features/api";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import { Button } from "./components/button";
const navigation = [
  { name: "Research Desk", icon: LayoutDashboard },
  { name: "Agent Court", icon: Scale },
  { name: "Evidence Vault", icon: FolderOpen },
  { name: "Market Shock Arena", icon: FlaskConical },
  { name: "Paper Portfolio", icon: BriefcaseBusiness },
  { name: "Forecast Ledger", icon: History },
  { name: "System Integrity", icon: ShieldCheck },
];
const descriptions = [
  "Company research, verified evidence and accountable forecasts.",
  "Independent testimony, cross-examination and the final verdict.",
  "Inspect the source behind each observation.",
  "Submit new information and inspect its effect on the decision.",
  "Position sizing, exposure and stress tests for simulated capital.",
  "Versioned commitments and their measured outcomes.",
  "Inspect evidence coverage, execution telemetry and source availability.",
];
const hashPage = () =>
  navigation.find(
    (n) => n.name.toLowerCase().replaceAll(" ", "-") === location.hash.slice(1),
  )?.name || "Research Desk";
function App() {
  const [context, C] = useState(
    sessionStorage.getItem("research-context") || "market",
  );
  const [page, P] = useState(hashPage),
    [symbol, S] = useState<SymbolId>(() => {
      const saved = sessionStorage.getItem("selected-company") as SymbolId;
      return tickers.includes(saved) ? saved : "RELIANCE";
    }),
    [data, D] = useState<View | null>(null),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [events, V] = useState<string[]>([]),
    [open, O] = useState<Evidence>(),
    [menu, M] = useState(false),
    [key, K] = useState(""),
    [retry, U] = useState(0);
  const request = useRef(0),
    mounted = useRef(true);
  const refresh = useCallback(async () => {
    if (context === "evidence") {
      await api("evidence");
      E("");
      return;
    }
    const req = ++request.current;
    const result = await api<View>("desk/" + symbol);
    if (req === request.current && mounted.current) {
      D(result);
      E("");
    }
  }, [symbol, context]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    D(null);
    E("");
    refresh().catch((e) => E(e.message));
  }, [refresh, retry]);
  useEffect(() => {
    const change = () => {
      P(hashPage());
      M(false);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  function go(name: string) {
    location.hash = name.toLowerCase().replaceAll(" ", "-");
    P(name);
    M(false);
    window.scrollTo(0, 0);
  }
  async function run() {
    B(true);
    E("");
    V([]);
    try {
      const { id } = await api<{ id: string }>("research", { symbol });
      const response = await fetch("/api/runs/" + id + "/events", {
        headers: sessionHeaders(),
        // The backend allows a five-minute hearing window; keep the SSE reader
        // open through that ceiling so a slow but valid hearing can commit and refresh.
        signal: AbortSignal.timeout(360000),
      });
      if (!response.ok || !response.body)
        throw Error("Could not open execution stream");
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let pending = "",
        completed = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const frames = pending.split("\n\n");
        pending = frames.pop() || "";
        for (const frame of frames) {
          if (!frame.startsWith("data: ")) continue;
          const item = JSON.parse(frame.slice(6));
          V(item.events.map((e: { step: string }) => e.step));
          if (item.state === "failed") throw Error(item.error);
          if (item.state === "completed") completed = true;
        }
      }
      if (!completed) throw Error("Research stream ended before confirmation");
      await refresh();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  const index = navigation.findIndex((n) => n.name === page),
    props = data ? { d: data, open: O, refresh } : null;
  return (
    <div className="app">
      {menu && (
        <button
          aria-label="Close navigation"
          className="mobile-overlay"
          onClick={() => M(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "show" : "")}>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          <span>SignalCourt</span>
        </div>
        <div className="brand-sub">RESEARCH TERMINAL</div>
        <div className="nav-label">Workspace</div>
        <nav>
          {navigation.map(({ name, icon: Icon }, i) => (
            <div key={name}>
              {i === 4 && <div className="nav-label secondary">Oversight</div>}
              <button
                className={page === name ? "nav active" : "nav"}
                onClick={() => go(name)}
              >
                <Icon size={17} />
                {name}
                {page === name && <span className="nav-dot" />}
              </button>
            </div>
          ))}
        </nav>
        <div className="side-footer">
          <ShieldCheck size={17} />
          <div>
            <strong>Paper environment</strong>
            <small>Educational research only</small>
          </div>
        </div>
      </aside>
      <main>
        <header className="top">
          <div className="crumb">
            <button
              className="mobile-toggle"
              aria-label="Open navigation"
              onClick={() => M(true)}
            >
              <Menu size={20} />
            </button>
            <Layers3 size={15} />
            <span>Workspace</span>
            <ChevronRight size={13} />
            <b>{page}</b>
          </div>
          <span className="feed-state">
            <i />
            {data?.marketSnapshotFallback
              ? "Pinned authorized market snapshot"
              : data?.mode === "Authorized"
                ? "Authorized market feed"
                : data
                  ? "Synthetic market feed"
                  : "Research terminal"}
          </span>
        </header>
        {data?.marketSnapshotFallback && (
          <div className="feed-fallback" role="status">
            Live market providers are temporarily unavailable. Showing this
            session’s latest permitted, validated market snapshot.
          </div>
        )}
        <div className="workspace">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span /> {index < 4 ? "RESEARCH WORKSPACE" : "DESK OVERSIGHT"}
              </div>
              <h1>{page}</h1>
              <p>{descriptions[index]}</p>
            </div>
            <div className="heading-actions">
              <select
                aria-label="Research context"
                disabled={busy}
                value={context}
                onChange={(e) => {
                  sessionStorage.setItem("research-context", e.target.value);
                  C(e.target.value);
                  D(null);
                  V([]);
                }}
              >
                <option value="market">
                  {context === "market" && data?.mode === "Synthetic"
                    ? "Configured Simulation"
                    : "Authorized Market Research"}
                </option>
                <option value="evidence">Live Evidence Investigation</option>
                <option value="synthetic">Synthetic Simulation</option>
              </select>
              <select
                aria-label="Selected company"
                disabled={busy}
                value={symbol}
                onChange={(e) => {
                  V([]);
                  sessionStorage.setItem("selected-company", e.target.value);
                  S(e.target.value as SymbolId);
                }}
              >
                {tickers.map((t) => (
                  <option key={t} value={t}>
                    {t}
                    {context === "market" && t !== "INFY"
                      ? " — filing coverage pending"
                      : ""}
                  </option>
                ))}
              </select>
              <Button onClick={run} disabled={!data || busy}>
                <Play size={14} fill="currentColor" />
                {busy ? "Research running…" : "Start research"}
              </Button>
            </div>
          </div>
          {err && (
            <div className="error" role="alert">
              {err}{" "}
              {err.includes("access code") ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sessionStorage.setItem("judge-code", key);
                    U((n) => n + 1);
                  }}
                >
                  <input
                    type="password"
                    aria-label="Judge access code"
                    value={key}
                    onChange={(e) => K(e.target.value)}
                  />
                  <button>Unlock desk</button>
                </form>
              ) : (
                <button onClick={() => U((n) => n + 1)}>Reload desk</button>
              )}
            </div>
          )}
          {events.length > 0 && (
            <details className="runlog">
              <summary>
                <Terminal size={14} />
                {events.at(-1)} <small>{events.length} execution events</small>
              </summary>
              <div>
                {events.map((s, i) => (
                  <span key={i}>{s}</span>
                ))}
              </div>
            </details>
          )}
          {context === "evidence" ? (
            <>
              <Investigation symbol={symbol} />
              <MarketQuote key={symbol} symbol={symbol} />
              <Readiness />
            </>
          ) : data && props ? (
            <>
              <div className="context">
                <span>
                  <i />{" "}
                  {data.mode === "Synthetic" ? "SIMULATION" : "AUTHORIZED FEED"}
                </span>
                <b>/</b>
                <span>{symbol}</span>
                <b>/</b>
                <span>Session {data.rows.at(-1)?.date}</span>
                <b>/</b>
                <span>
                  {data.analysts.startsWith("local-")
                    ? "Rule-based analysts"
                    : data.analysts}
                </span>
              </div>
              <motion.div
                key={page}
                initial={{ opacity: 0.72 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.13 }}
              >
                {page === "Research Desk" ? (
                  <Research
                    d={data}
                    select={(s) => {
                      if (!busy) {
                        V([]);
                        S(s);
                      }
                    }}
                    open={O}
                    go={go}
                  />
                ) : page === "Agent Court" ? (
                  <Court {...props} />
                ) : page === "Evidence Vault" ? (
                  <Vault {...props} />
                ) : page === "Market Shock Arena" ? (
                  <Arena {...props} />
                ) : page === "Paper Portfolio" ? (
                  <Portfolio {...props} />
                ) : page === "Forecast Ledger" ? (
                  <Ledger {...props} />
                ) : (
                  <Integrity {...props} />
                )}
              </motion.div>
            </>
          ) : err ? (
            <>
              <MarketQuote key={symbol} symbol={symbol} />
              <Readiness />
            </>
          ) : (
            <div className="empty">Loading market snapshot…</div>
          )}
          <footer>
            <ShieldCheck size={14} />
            {disclosure}
          </footer>
        </div>
      </main>
      <Drawer e={open} close={() => O(undefined)} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
