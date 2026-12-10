# SignalCourt

**Where every market claim stands trial.** An educational Indian-equities research desk for the PromptWaves “Signal in the noise” challenge: research companies, debate evidence, commit to testable probabilities, resist planted claims and manage a paper portfolio.

## Verified capabilities

- Actual authorized EOD research for **INFY, HDFCBANK and ICICIBANK**, with seven roles: Bull, Bear, Quant, Forensic, two rebuttals and Judge.
- Original SEC filings, banking metrics, source passages, news observations and separately classified sentiment.
- Hash-linked probability commitments over 20 aligned trading sessions against NIFTY 50; no claim of predictive superiority.
- Genuine RBI shock reanalysis: INFY 50.62% ? 49.63%, version 2, portfolio unchanged. Altered numerical claim contradicted; poisoned PDF quarantined with unchanged decision fingerprint and portfolio.
- Paper portfolio: INFY and ICICI holdings; HDFC correctly remains unallocated at 49.25%. Position 15%, sector 30%, cash floor 10%, drawdown breaker 10%; valuation, vetoes and stress scenarios.
- Analyst/beginner explanations, Hindi support, educational disclosures and paper trades only.

## Architecture and sources

React/Vite/Tailwind, Radix, Recharts and Motion share one Express/Node origin. TypeScript and Zod enforce contracts. SSE reports real progress and local budget queueing. MongoDB Atlas persists sessions, evidence and commitments with revision checks. PDF.js extracts untrusted PDF text. Vitest/Supertest/Playwright cover regression workflows.

AI order: **Groq ? OpenRouter ? Gemini**. Tested primary: `openai/gpt-oss-120b`; pinned free fallback: `nvidia/nemotron-3.5-super-vl:free`; Gemini configuration: `gemini-3.8-flash` (observed provider failures remain possible). Schema and citation checks remain strict; bounded correction and quota-aware queues do not bypass provider limits.

Market order: **BharatStock ? IndianAPI**, subject to operator permissions. BharatStock supplied aligned stock/NIFTY EOD histories. IndianAPI is a permitted fallback but account capabilities can limit benchmark coverage. SEC EDGAR XBRL and original 6-K/20-F filings/exhibits provide financial disclosures. RBI and SEBI originals/RSS and Tavily official-source discovery support investigations. Search snippets are not admitted as facts. NSE access remains disabled without permission. Optional operator-authorized feed support is documented in [authorized-feed.md](docs/authorized-feed.md).

Actual market research uses provider data, including explicitly dated cached EOD history; it is not an intraday quote service. Synthetic Simulation is an explicitly selected isolated fixture context, never an automatic substitute for failed authorized data. Private source caches and raw provider reports are excluded from Git.

## Methodology and limits

Forecasts combine deterministic relative-return statistics with bounded, evidence-supported Judge adjustments and strong shrinkage toward neutral. The ledger retains inputs, timestamps, hashes and original citations. Finite historical samples do not establish calibrated superiority. Paper sizing is volatility-aware and can abstain; unsupported, stale or insufficient evidence cannot force a trade.

The firewall verifies typed claims against independently retrieved originals, detects instruction-like content and duplicate amplification, and excludes unsupported inputs. This is not universal manipulation resistance: OCR, visual/hidden-layer PDF comparison and arbitrary financial-table extraction are not implemented. Source outages, free-tier quotas and model failures can cause abstention. Full live coverage is verified for the three companies above, not every watchlist symbol. Sentiment measures source language, not verified business truth.

## Local setup

Use Node.js 22.16+:

```sh
npm ci
cp .env.example .env
npm run dev
```

Open `http://127.0.0.1:5173`. Populate server-only credentials and a strong judge access code for authorized research. Set permission/free-tier assertions only for accounts whose scope is established. Without credentials, explicitly select Synthetic Simulation.

```sh
npm test
npm run build
npm run test:e2e
npm start
```

Browser tests use installed Edge on Windows or Playwright Chromium (`npx playwright install chromium`); `BROWSER_PATH` overrides the executable. Tests use mocked/synthetic inputs, not paid provider calls.

## Final release verification

135 automated tests passed. Browser/build/startup results are recorded in [final integration report](docs/final-integration-report.md). Saved live verification: all three seven-role hearings, 28 validated claims after the genuine shock, intact chain, excluded-input invariance, multi-company holdings and MongoDB persistence after restart. Historical verification consumed 38 market requests; release regression checks make no AI or market calls. Updated credentials were not smoke-tested.

## Manual Render deployment

1. Connect `https://github.com/ChauhanAbhinav2400/promptwaves`, branch `main`, using **New ? Blueprint** and `render.yaml`.
2. Keep the single Docker web service. Docker runs `npm ci`, the production build, and `npm start`. Express serves `dist` and same-origin `/api`; health path is `/api/health`.
3. Enter server secrets: `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `BHARATSTOCK_API_KEY`, `INDIAN_API_KEY`, `TAVILY_API_KEY`, `MONGODB_URI`, `JUDGE_ACCESS_CODE`; supply a real `SEC_USER_AGENT` contact.
4. Use `NODE_ENV=production`, `HOST=0.0.0.0`, `COOKIE_SECURE=true`; let Render assign `PORT`. Preserve all model, ordering, quota and queue values from the Blueprint. `AI_QUEUE_WAIT_MS=130000`, `AI_DEADLINE_MS=150000`; the hearing deadline is 300 seconds.
5. Confirm account scope before setting `BHARATSTOCK_USAGE_CONFIRMED`, `INDIAN_API_USAGE_CONFIRMED`, `GROQ_FREE_TIER_CONFIRMED`, `GEMINI_FREE_TIER_CONFIRMED` to `true`. Keep `AI_FREE_ONLY=true` and `NSE_LICENSE_CONFIRMED=false`.
6. Allow Render outbound access in Atlas. MongoDB is required for durable deployment records; filesystem caches are optional and repopulate on loss. Free-service cold starts and provider quotas can delay judging.
7. Deploy manually, then confirm HTTPS secure cookies, health, SSE and persistence at the hosted origin. Local verification does not establish hosted TLS or Atlas network access from Render.

The complete supported variable template (blank secrets, safe assertions) is [.env.example](.env.example); the production defaults are [render.yaml](render.yaml). Optional `AUTHORIZED_FEED_URL`/`FEED_TOKEN` are only needed for that alternative feed. `DATA_DIR` selects writable local cache storage. No browser build receives API credentials.

## Disclosure

Developed with OpenAI Codex assistance. Runtime AI providers are disclosed above and recorded per role. No real brokerage connection or real-money trading exists.

**Research and education only, not investment advice. Forecasts are uncertain; returns are not guaranteed. All trades and balances are simulated.**
