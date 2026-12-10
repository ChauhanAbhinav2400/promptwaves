import { Routing } from "./Routing";
import { useState } from "react";
import { api } from "../features/api";
import { Section, Tag } from "./ui";
import type { Check } from "../../../backend/src/services/readiness";
export function Readiness() {
  const [checks, setChecks] = useState<Check[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [usage, setUsage] = useState("");
  return (
    <>
      <Routing />
      <Section
        title="System readiness"
        aside={
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const r = await api<{
                  checks: Check[];
                  metrics: {
                    calls: number;
                    tokens: number;
                    failures: number;
                    latencyMs: number;
                  };
                }>("readiness", {});
                setChecks(r.checks);
                setUsage(
                  r.metrics.calls +
                    " HTTP attempts · " +
                    r.metrics.tokens +
                    " reported tokens · " +
                    r.metrics.failures +
                    " failed attempts · " +
                    r.metrics.latencyMs +
                    " ms cumulative request latency (this server process)",
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Checking…" : "Run Diagnostics"}
          </button>
        }
      >
        <div className="content">
          {error && <p role="alert">{error}</p>}
          {usage && <p>{usage}</p>}
          {checks.length ? (
            checks.map((c) => (
              <div className="dl-row" key={c.name}>
                <div>
                  <strong>{c.name}</strong>
                  <p>{c.detail}</p>
                  <small>{c.ms} ms</small>
                </div>
                <Tag tone={c.status === "WORKING" ? "green" : "amber"}>
                  {c.status}
                </Tag>
              </div>
            ))
          ) : (
            <p>
              Run connection probes and inspect the latest recorded test
              results.
            </p>
          )}
        </div>
      </Section>
    </>
  );
}
