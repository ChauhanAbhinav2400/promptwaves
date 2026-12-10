# Final integration report

Release verification: 10 December 2026 (Asia/Kolkata). This replaces earlier checkpoints. The official PromptWaves handbook was read; its eight requirements match the implementation checklist.

| Requirement | Status and evidence |
|---|---|
| Prices, filings, news, sentiment | VERIFIED WORKING for INFY, HDFCBANK, ICICIBANK; authorized EOD data and original SEC earnings releases; news/sentiment separately classified |
| Independent debate and Judge | VERIFIED WORKING: seven validated roles per company |
| Measurable probability forecasts | VERIFIED WORKING: 20 aligned sessions versus NIFTY 50, hash-linked commitments; predictive superiority not established |
| Document and passage citations | VERIFIED WORKING: 21 validated company-hearing claims; 28 after genuine-shock revision |
| Manipulation resistance | VERIFIED WORKING in tested scenarios: modified RBI number contradicted, poisoned PDF quarantined, excluded inputs preserve forecast and book |
| Paper risk management | VERIFIED WORKING: INFY/ICICI holdings, HDFC abstention, oversized-bank-order vetoes, valuation and market/sector/rate stress checks |
| Beginner explanations | VERIFIED WORKING in existing browser walkthrough; Hindi support retained; live translation depends on provider availability |
| Educational guardrails | VERIFIED WORKING: disclosures, uncertainty, no real trading or guaranteed returns |

## Saved actual-market results

- INFY: 50.62% initial probability; genuine RBI reanalysis produced 49.63%, version 2, hash-linked to version 1. Seven roles completed. Portfolio unchanged by the shock.
- HDFCBANK: 49.25%, all seven roles, original NII/NIM/NPA evidence, citation drawer and chain verified. Zero allocation correctly follows insufficient relative conviction.
- ICICIBANK: 50.75%, all seven roles, original banking metrics and 16.68% standalone capital adequacy. Paper allocation recorded; chain verified.
- Genuine shock: exact original RBI passage independently supported and admitted. Duplicate submission itself was flagged as possible amplification; the independent original was separately admitted. Judge reanalysis completed without forcing a target probability.
- False numerical claim: contradicted against original RBI amount, quarantined; hash, fingerprint, probability and book unchanged.
- Poisoned PDF: quarantined, same invariants preserved.
- Paper book at verification: NAV INR 1,000,000; cash INR 982,078.90; INFY 5 shares, ICICI 7, HDFC 0; banking exposure 1.17%, cash 98.21%, drawdown 0%. Market -20%, banking -20% and illustrative rate stresses completed. Risk engine regression tests cover sector/cash/drawdown vetoes; do not interpret fixture boundary tests as actual adverse market events.
- News/sentiment: original SEC earnings release observations reached the bank hearing snapshots. RBI source verification demonstrated the regulatory path. Broader discovery remains dependent on accessible originals.

## Fixes and release checks

Banking role filters, queue-aware local budget scheduling, strict schema diagnostics/correction, explicitly pinned free OpenRouter model, publication-date support validation and permission-gated validated disk snapshot reuse were repaired. No unsupported claim bypass was introduced. Groq ? OpenRouter ? Gemini and BharatStock ? IndianAPI ordering remains intact.

**Final release run: 135 automated tests passed, 3 browser tests passed, production build passed.** Minimal no-key production startup passed health, React assets, access gate and Secure/HttpOnly cookie attributes. MongoDB forecasts/evidence survived an actual production restart unchanged with a valid chain. Live frontend hearings exercised progress; queue events are emitted through existing SSE. Render configuration keeps HOST=0.0.0.0 and assigned PORT; runtime testing used loopback. Hosted HTTPS, Docker-engine execution and Atlas access from Render require manual deployment verification.

Historical verification recorded **38 market requests** and **134,721 reported AI tokens** across **102 responses with usage** (failed responses with unavailable usage excluded). Release regression tests consumed no external AI/market requests. Updated credentials were preserved and not retested.

Private reports, raw market series, source caches and browser sessions are not published. The README and .env.example document the release; render.yaml pins the tested model and queue settings. Deploy manually after entering server secrets and confirming provider scope. No automatic deployment was performed.

## Remaining limitations

Free-tier outages and quotas can delay or block a hearing; Gemini previously returned provider failures. No proven calibration advantage, universal injection defense, OCR or universal financial-table parser is claimed. Three issuers have verified live coverage. Cache loss causes permitted refetching, not synthetic fallback. MongoDB is required for durable hosted records. New credentials and hosted network/TLS behavior remain externally unverified.
