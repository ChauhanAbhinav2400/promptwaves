import { useState } from "react";
import { api } from "../features/api";
import { Section, Tag } from "./ui";
import type { Audit } from "../../../backend/src/agents/router";
export function Routing() {
  const [rows, R] = useState<(Audit & { at: string; event: string })[]>([]),
    [error, E] = useState("");
  return (
    <Section
      title="Provider routing timeline"
      aside={
        <button
          onClick={async () => {
            try {
              const r = await api<{ events: typeof rows }>("providers/routing");
              R(r.events.slice(-30).reverse());
              E("");
            } catch (e) {
              E((e as Error).message);
            }
          }}
        >
          Refresh routing
        </button>
      }
    >
      <div className="content">
        <p>
          Observed tasks from this server process. Completed roles retain their
          outputs when another role changes provider. No failure events are
          simulated here.
        </p>
        {error && <p role="alert">{error}</p>}
        {!rows.length && (
          <p>No events loaded. Run a hearing or diagnostics, then refresh.</p>
        )}
        {rows.map((e, i) => (
          <div className="dl-row" key={i}>
            <div>
              <strong>
                {e.role} · {e.provider} / {e.model}
              </strong>
              <p>
                {e.fallbackReason || "Primary eligible provider"} ·{" "}
                {e.tokens ?? "unknown"} tokens · {e.ms} ms · {e.retries} retries
              </p>
              <small>
                {e.at} · request {e.requestId}
                {e.upstream ? " · " + e.upstream : ""}
              </small>
            </div>
            <Tag tone={e.validated ? "green" : "amber"}>{e.event}</Tag>
          </div>
        ))}
      </div>
    </Section>
  );
}
