import { useState, useEffect, useRef } from "react";
import { api } from "../features/api";
import { Section, Tag } from "./ui";
import type { SymbolId } from "../../../packages/shared/index.ts";
type Report = {
  status: string;
  detail: string;
  attempts: string[];
  claims: {
    claim: { text: string };
    verdict: string;
    reason: string;
    quote?: string;
    url?: string;
    material: boolean;
  }[];
};
export function Investigation({ symbol }: { symbol: SymbolId }) {
  const [text, T] = useState(""),
    [file, F] = useState<File>(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [steps, S] = useState<string[]>([]),
    [report, R] = useState<Report>();
  const alive = useRef(true);
  async function follow(id: string) {
    const start = Date.now();
    B(true);
    try {
      while (alive.current && Date.now() - start < 240000) {
        const r = await api<{
          state: string;
          events: { step: string }[];
          result?: Report;
          error?: string;
        }>("runs/" + id);
        if (!alive.current) return;
        S(r.events.map((e) => e.step));
        if (r.state === "failed")
          throw Error(r.error || "Investigation failed");
        if (r.state === "completed") {
          R(r.result);
          sessionStorage.removeItem("investigation-run");
          return;
        }
        await new Promise((ok) => setTimeout(ok, 900));
      }
      if (alive.current)
        throw Error(
          "Investigation remains pending. Reload to resume tracking.",
        );
    } catch (e) {
      if (alive.current) E((e as Error).message);
    } finally {
      if (alive.current) B(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    const id = sessionStorage.getItem("investigation-run");
    if (id) void follow(id);
    return () => {
      alive.current = false;
    };
  }, []);
  async function run() {
    B(true);
    E("");
    R(undefined);
    S(["Submitting for investigation"]);
    try {
      if (file && file.size > 2097152) throw Error("PDF exceeds 2 MiB");
      const { id } = file
        ? await api<{ id: string }>(
            "investigations/documents/" + symbol,
            undefined,
            {
              method: "POST",
              headers: { "Content-Type": "application/pdf" },
              body: file,
            },
          )
        : await api<{ id: string }>("investigations", { symbol, text });
      sessionStorage.setItem("investigation-run", id);
      await follow(id);
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  return (
    <Section title="Live Evidence Investigation">
      <div className="content">
        <p>
          Investigate original financial sources without requiring market
          prices. Findings do not create a live forecast or change paper
          balances.
        </p>
        <label>
          Event or official source URL
          <textarea
            aria-label="Investigation event"
            value={text}
            onChange={(e) => T(e.target.value)}
            maxLength={24000}
          />
        </label>
        <label>
          Or upload a PDF (2 MiB maximum)
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => F(e.target.files?.[0])}
          />
        </label>
        <button disabled={busy || (!file && !text.trim())} onClick={run}>
          {busy ? "Investigating…" : "Investigate evidence"}
        </button>
        {error && <p role="alert">{error}</p>}
        {steps.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        {report && (
          <>
            <Tag>{report.status}</Tag>
            <p>{report.detail}</p>
            {report.attempts.map((a, i) => (
              <p key={i}>
                <small>{a}</small>
              </p>
            ))}
            {report.claims.map((c, i) => (
              <article key={i}>
                <h3>{c.claim.text}</h3>
                <Tag>{c.verdict}</Tag>
                <p>{c.reason}</p>
                {c.quote && <blockquote>{c.quote}</blockquote>}
                {c.url && (
                  <a href={c.url} target="_blank" rel="noreferrer">
                    Original document
                  </a>
                )}
                <p>
                  {c.material
                    ? "Potentially material; quantitative impact requires eligible market data."
                    : "No material thesis change established."}
                </p>
              </article>
            ))}
          </>
        )}
      </div>
    </Section>
  );
}
