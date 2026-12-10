import { useState } from "react";
import { api, money } from "../features/api";
import { Section, Tag } from "./ui";
import type { SymbolId } from "../../../packages/shared/index.ts";
type Quote = {
  company: string;
  isin: string;
  price: number;
  industry: string;
  historySessions: number;
  retrieved: string;
  priceKind: string;
  capability: string;
  lastHistoryDate: string;
};
export function MarketQuote({ symbol }: { symbol: SymbolId }) {
  const [q, Q] = useState<Quote>(),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  return (
    <Section
      title="Permitted company data"
      aside={
        <button
          disabled={busy}
          onClick={async () => {
            B(true);
            Q(undefined);
            try {
              Q(await api<Quote>("providers/indianapi/" + symbol));
              E("");
            } catch (e) {
              E((e as Error).message);
            } finally {
              B(false);
            }
          }}
        >
          {busy ? "Retrieving…" : "Check IndianAPI quote"}
        </button>
      }
    >
      <div className="content">
        <p>
          Stock prices can be inspected independently. A complete, compatible
          stock and benchmark history is required for quantitative research.
        </p>
        {error && <p role="alert">{error}</p>}
        {q && (
          <>
            <Tag>IndianAPI · partial market coverage</Tag>
            <h3>
              {q.company} · {money(q.price)}
            </h3>
            <p>
              {q.isin} · NSE · {q.industry}
            </p>
            <p>
              {q.priceKind}. Retrieved {q.retrieved}.
            </p>
            <p>
              {q.historySessions} stock history observations; last date{" "}
              {q.lastHistoryDate}.
            </p>
            <p>
              {q.capability}. No probability or portfolio mark is derived from
              this partial response.
            </p>
          </>
        )}
      </div>
    </Section>
  );
}
