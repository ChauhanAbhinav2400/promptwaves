# Requirements traceability

The current eight-requirement status and saved live results are in [final integration report](final-integration-report.md). This release supports verified actual-market hearings for INFY, HDFCBANK and ICICIBANK.

| Area | Implementation | Regression coverage |
|---|---|---|
| Market and financial evidence | backend/src/providers | market-router, commercial-contract, sec-filings tests |
| Debate, fallback and queueing | backend/src/agents | router, banking-context, model tests |
| Citations and manipulation | backend/src/evidence; backend/src/security | claim-contract, firewall, investigation tests |
| Forecast commitments | backend/src/forecasting | model, reliability, forecast-risk tests |
| Paper portfolio | backend/src/portfolio | marks, forecast-risk tests |
| Session persistence | backend/src/services/store.ts | persistence-contract, API tests; saved MongoDB restart check |
| Beginner UI and guardrails | frontend/src | e2e/desk.spec.ts |
| Render service | Dockerfile; render.yaml; backend/src/server.ts | production build and local no-key startup checks |

Live observations do not establish universal source coverage, predictive superiority or immunity to every manipulation attack. Private raw reports remain local.
