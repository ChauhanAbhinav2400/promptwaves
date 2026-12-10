# Evaluation report — 10 December 2026

[Final verification](final-verification.json) records command exit codes and current automated/browser counts. Unit tests use deterministic data or mocked transport. Live provider results are separate and are never substituted for fixture results.

## Security and evidence

The original 20-case regression corpus admitted four supported statements, blocked 12 adversarial statements and held four ambiguous statements. No excluded item changed its forecast or book. See [evaluation.json](evaluation.json).

A separate 45-case synthetic holdout was frozen before evaluation, with a SHA-256 manifest in fixtures/holdout-v1.sha256. Five direct typed claims passed; 40 altered, unsupported or adversarial items were held. False admissions: 0. False rejections on those five direct cases: 0. Decision/book invariant failures: 0. The heuristic flagged only six of ten adversarial examples; absence of a heuristic flag did not authorize evidence. This corpus was authored within this implementation effort, not supplied by an external evaluator. It exercises deterministic typed support, not broad live-model semantic accuracy. [Holdout details](holdout-report.json).

Additional tests cover source category/issuer domain, exact passage, substituted entity/value/unit/currency/period/date, negation/allegations, unsupported publication dates, no-snippet admission, context isolation, safe PDF handling, provider failures and immutable snapshots. Live quarantine passed against Atlas using a previously committed synthetic forecast.

The secret scan compares configured secrets against shareable source/docs/tests/built client and Git text history, plus common credential patterns. No matches were found. This does not prove provider-side revocation of previously exposed credentials. The final online npm audit executed successfully after an earlier automatic approval-review usage limit cleared: zero vulnerabilities. See [dependency-audit.json](dependency-audit.json).

## Forecast reliability

Every synthetic symbol has 521 weekday observations and 26 non-overlapping 20-session outcomes. Five outcomes warm up the estimators; the next five select a frozen method; 16 remain held out. Predictions for each window use only observations available at its start. Candidates are constant 50%, Laplace historical frequency, beta-prior shrinkage and bounded relative momentum.

For each candidate the report records Brier score, Brier skill versus 0.25, log loss and sample size. Reliability bins are omitted below 50 held-out observations. At least 30 independent held-out outcomes and a selected-method Brier below 0.245 are required by the current conservative gate before reporting observed advantage. The fixture cannot satisfy that sample threshold. Current relative baselines therefore shrink strongly toward 50%; bounded evidence adjustments remain explicit uncalibrated assumptions.

The older expanding-frequency backtest remains available for comparison: it scored worse than constant 50% on all six synthetic series. The new gate does not manufacture an advantage by selecting the best held-out result. Shared benchmark/dates make cross-symbol outcomes dependent. No real-market forecast calibration or investment-performance claim is established.

## Live providers and persistence

The final live workflow passed all four checks: seven-role hearing and MongoDB hash readback, quarantine invariance, Hindi literal preservation, and supported training-event revision. The first hearing reported 5,153 tokens over 7.723 seconds including preparation/persistence. The excluded allegation investigation took 97.791 seconds; provider outages contributed. [Final live report](live-workflow.json).

An earlier recorded run contains a successful atomic-claim task on OpenRouter after Groq local quota pressure and Gemini provider failures. The run's persistence check failed before the MongoDB undefined-field fix; keep that failure visible. The final run passed persistence but did not contain a successful fallback task. [Earlier routing/serialization report](live-workflow-serialization-failure.json).

Gemini's small schema probe passed, but a later agent-contract request returned HTTP 504 after 29.272 seconds. OpenRouter's agent-contract probe returned valid JSON from particle-ai/particle-1:free in 10.357 seconds, 285 tokens. These are point-in-time observations, not availability guarantees.

## Portfolio and browser

Tests exercise whole shares, average-cost accounting, realized/unrealized P&L, cash, position/sector limits, drawdown, stress, stale forecasts and context boundaries. A provider/action-basis change with unreconciled marks suspends valuation-dependent activity. Automatic corporate-action booking, dividends, fees and slippage remain outside the implementation.

The three browser tests cover the judge walkthrough, Hindi, exact passage drawer, quarantine, supported revision, sizing/veto/stress, ledger, mobile width/navigation, and market failure with evidence/simulation access. A neutral or weak forecast may correctly retain cash. The browser assertion permits that result instead of forcing a purchase.
