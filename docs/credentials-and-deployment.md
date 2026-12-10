# Credentials and deployment

Use the [README deployment steps](../README.md#manual-render-deployment), [.env.example](../.env.example) and [Render Blueprint](../render.yaml). The templates contain no actual credentials. Existing local credentials are not modified by this release.

Secrets: GROQ_API_KEY, OPENROUTER_API_KEY, GEMINI_API_KEY, BHARATSTOCK_API_KEY, INDIAN_API_KEY, TAVILY_API_KEY, MONGODB_URI, JUDGE_ACCESS_CODE. Supply a real SEC_USER_AGENT contact. Optional alternative feed: AUTHORIZED_FEED_URL and FEED_TOKEN.

Keep AI_PROVIDER_ORDER=groq,openrouter,gemini; MARKET_DATA_PROVIDER_ORDER=bharatstock,indianapi; AI_FREE_ONLY=true. Pinned OpenRouter model: nvidia/nemotron-3.5-super-vl:free. AI_QUEUE_WAIT_MS=130000; AI_DEADLINE_MS=150000. Existing RPM/TPM/concurrency values are in render.yaml; do not raise them beyond account allowances.

Confirm scope before enabling usage and free-tier flags. Production: NODE_ENV=production, HOST=0.0.0.0, COOKIE_SECURE=true, Render-assigned PORT. Atlas must allow the Render service to connect. MARKET_DISK_CACHE=true is optional; ephemeral cache loss triggers ordinary permitted acquisition. Durable forecasts use MongoDB.

Local production and restart persistence passed. Manual Render deployment, hosted HTTPS/SSE checks and connectivity with updated credentials remain operator steps. No deployment was performed.
