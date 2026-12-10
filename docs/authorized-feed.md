# Authorized feed contract

For the built-in IndianAPI/BharatStock integration, see [current provider status](final-integration-report.md). The contract below is retained for an explicitly selected alternative authorized feed.

This is an operator-supplied HTTPS adapter, not a hosted data vendor. SignalCourt does not sell access or provide a feed URL. Choose it only when your provider explicitly permits the intended storage, derived research, paper simulations and external judge display.

Set MARKET_DATA_PROVIDER=authorized, AUTHORIZED_FEED_URL to your adapter endpoint and JUDGE_ACCESS_CODE to a strong shared judge code. FEED_TOKEN is optional when the endpoint needs bearer authentication. Never put credentials in the URL.

## Request

GET the configured URL with query parameter symbol=RELIANCE (or TCS, INFY, HDFCBANK, ICICIBANK, ITC).
If FEED_TOKEN is set, the request sends Authorization: Bearer followed by that token.
The adapter rejects redirects and non-HTTPS endpoints, times out after six seconds per attempt, makes at most two attempts, limits responses to 1,250,000 bytes, and caches a validated snapshot for 60 seconds.

## Response

Return HTTP 200 with JSON matching [the generated complete JSON Schema](authorized-feed.schema.json). Unknown top-level, row, document and fact fields are rejected. The schema comes directly from backend/src/providers/market.ts and packages/shared/index.ts. Regenerate it using npx tsx scripts/export-contract.ts.

Required top-level fields:

| Field | Contract |
| --- | --- |
| provider | Nonempty provider name, maximum 80 characters |
| symbol | Exact requested supported ticker |
| currency | Literal INR |
| benchmark | Literal NIFTY 50 |
| convention | Literal split-adjusted price return |
| ref | Original source URL |
| rows | 21–2400 ascending unique common-session rows |
| documents | 0–24 independently sourced current records |
| releases | 0–24 independently sourced event records available for corroboration |

Each row requires date (YYYY-MM-DD), positive close (INR), positive benchmark (index points), and may contain nonnegative volume (shares). Do not fabricate missing volume. Missing or nontrading sessions are omitted, not forward-filled. Dates cannot be in the future. Price-return observations exclude dividend reinvestment. Stock and index must refer to aligned sessions and comparable share bases.

Each document requires title, ref, source, symbol, provider, published (ISO UTC), passage (1–2400 characters), and fact. Optional page and locator identify the supporting passage. All record symbols must equal the request. source is one of Filing, News, Sentiment, Policy release, Exchange record, Price series, Calculated metric. fact has key, finite numeric value, unit, period, stance (-1, 0, 1). Permitted keys are fully enumerated in the schema. Do not synthesize source passages, publication dates or stance from unsupported claims.

Documents are untrusted after schema validation: the firewall applies predicate, number, source and instruction checks. A valid schema does not prove a fact true. The provider contract is a trust boundary and must supply licensed primary records. Empty documents usually cause forecast abstention because a filing or exchange record is required. Five completed 20-session windows are also required.

The endpoint is configured by a server operator, never by a submitted document or browser request. Input URL fetching uses a separate registry/public-IP gate. A historical feed is accepted for display but stale authorized snapshots abstain from current forecasting. There is currently no separate point-in-time historical replay control.
