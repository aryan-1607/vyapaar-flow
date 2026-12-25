# VyaparFlow — Multi-tenant Order & Inventory SaaS

## Running Locally

### Backend
```bash
cd backend
cp .env.example .env   # fill DATABASE_URL and a long random JWT_SECRET
npm install
npm run migrate        # applies migrations 001 through 011 (idempotent)
npm run dev            # http://localhost:4000
npm test               # Jest integration tests (requires PostgreSQL)
npm run eval:ai        # 84-question golden-set eval (offline heuristic planner)
npm run rag:backfill   # build the hybrid RAG knowledge index (help + workspace docs)
```

### Optional: Seed 6 Months of Demo Data (for AI Forecasts & Chat)
```bash
npm run seed:demo -- you@company.com
```

### Frontend
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (proxies /api -> http://localhost:4000)
npm test               # Vitest unit tests
npm run build          # Production build
```

## Key Environment Variables (no values)
| Variable | Purpose |
|----------|---------|
| `NODE_ENV` | Defaults to `production` when unset (fail-safe). Set `development` locally. |
| `DATABASE_URL` | PostgreSQL connection string |
| `TEST_DATABASE_URL` | Optional separate PostgreSQL DB for Jest tests |
| `JWT_SECRET` | Long random secret used to sign JWTs and pepper OTP hashes |
| `JWT_EXPIRES_IN` | Short-lived access token TTL (default `15m`) |
| `REFRESH_TOKEN_DAYS` | Refresh token cookie TTL in days (default `7`) |
| `TRUST_PROXY` | Set `true` behind reverse proxies (Nginx, Render, Railway) |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated |
| `FRONTEND_URL` / `API_URL` | Base URLs for OAuth callbacks, reset & invite links |
| `ENABLE_DEV_OAUTH` | **Local-only** dev OAuth sandbox (`false` by default). Server refuses to start if `true` in `production`. |
| `REQUIRE_EMAIL_VERIFICATION` | `false` by default (soft banner gate). Set `true` to block unverified users. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth 2.0 credentials |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Optional SMTP email delivery |
| `RESEND_API_KEY` | Optional Resend HTTP email fallback |

## Security & Architecture Highlights (Fixes F1–F20)
- **Fail-safe Dev OAuth (F1):** Defaults to `production`, requires explicit `ENABLE_DEV_OAUTH=true` + localhost + non-production; refuses to boot if enabled in production.
- **Session lifecycle (F2, F8):** Short-lived in-memory access JWTs + rotating `httpOnly` refresh token cookies + DB `token_version` invalidation on password change, role change, deactivation, and logout-all. Wrong current password returns `400 WRONG_CURRENT_PASSWORD` so users are never logged out on typos.
- **Soft email verification (F3, F14):** Unverified users see a persistent reminder banner instead of being locked out when SMTP is down; Google-verified emails are automatically trusted; OTP emails send **before** saving HMAC-hashed OTPs; OTP is only sent when the user clicks the button (no auto-send on refresh).
- **Rate limiting & OTP hardening (F4, F5, F6):** Sliding-window rate limiters on auth endpoints (`Retry-After` + `429`), 60s OTP cooldown, hourly cap, 5-attempt OTP invalidation, and pending email changes keep the old verified address until verified.
- **OAuth pre-hijack & CSRF protection (F7, F16, F17):** Verifies Google `email_verified`, clears untrusted pre-registered password hashes when linking a verified Google account, binds OAuth `state` to an `httpOnly` nonce cookie, and strips `#token=` from the URL hash immediately.
- **Validation, overflow, search, timezone & inventory fixes (F9–F15, F19, F20):** Strict date/currency/timezone validation, numeric overflow caps, lightweight avatar proxy endpoint (`/api/v1/auth/avatar/:userId`), yearly order number reset, tenant-timezone dashboard boundaries (week starts Monday), escaped `ILIKE` wildcards, uncapped `GET /api/v1/inventory/summary`, global `ErrorBoundary`, and route-level lazy loading.

## Day 4 Core Features (N1–N5)
- **N1 Invoice (`/orders/:id/invoice`):** Print/PDF-ready invoice view using immutable order snapshots, tax rate breakup, amount in words, and `CANCELLED`/`RETURNED` watermarks.
- **N2 AI Insights (`/ai/insights`):** Demand forecasting (7/14/30d), EWMA + weekday seasonality with MAE/MAPE backtest, cold-start indicators, reorder suggestions, and anomaly alerts (owner/admin/manager).
- **N3 AI Assistant (`/ai/chat`):** Safe read-only tool engine (top products, low stock, sales summary, reorders, top customers) with server-injected `tenant_id`, monthly usage meter, conversation history, reasoning drawer, and manual confirmation guards.
- **N4 Auth Completion:** Forgot Password (`/forgot-password`), Reset Password (`/reset-password`), silent refresh token renewal, and Log Out Everywhere in Profile.
- **N5 Team Management (`/team`):** Role change dropdown, activate/deactivate, remove user (with self/last-owner protections), email invitations (`/accept-invite`) with resend/revoke, last-login tracking, and temporary password prompt for directly added accounts.

## AI Assistant, RAG, Documents & Forecasting

The AI layer follows one rule: **the LLM is the brain, deterministic tools are the hands**. Every number shown in chat, insights or documents comes from tenant-scoped SQL/statistical tools; the model only chooses tools, explains results and drafts actions. The original rule-based engine remains as the fallback whenever no provider is configured, the kill switch is off, budget/quota is exceeded, or the provider errors/times out.

### Using free LLM providers (Gemini + Groq + OpenRouter together)
All OpenAI-compatible gateways work through one adapter; only keys and model names come from `.env` (never hardcoded). You can configure all three free tiers at once and let the app fail over automatically:
```env
# Primary provider
AI_PROVIDER=gemini
GEMINI_API_KEY=...
AI_MODEL=gemini-2.0-flash

# Alternates: used automatically if the primary errors, times out or returns an empty answer.
# Each alternate needs its own key AND its own AI_MODEL_<PROVIDER>.
GROQ_API_KEY=gsk_...
AI_MODEL_GROQ=llama-3.3-70b-versatile
OPENROUTER_API_KEY=sk-or-...
AI_MODEL_OPENROUTER=deepseek/deepseek-chat-v3-0324:free

# Optional: explicit failover order (default: openrouter, groq, gemini, ...)
AI_FALLBACK_PROVIDERS=groq,openrouter
```
- Model names change over time. List the current models (for OpenRouter only free, tool-capable ones) with `npm run ai:check -- --models`, then verify tool calling end-to-end with `npm run ai:check` (shows the resolved provider chain, masked keys, latency, whether the model called the test tool, and token usage). `-- --provider=groq` limits the check/list to one gateway.
- The primary is chosen by `AI_PROVIDER`; if empty, the first provider that has a key and a model wins (OpenRouter -> Groq -> Gemini -> DeepSeek -> ..., with OpenAI keeping priority when `OPENAI_API_KEY` is set). With no key at all the built-in rule engine answers and the UI labels it as a fallback.
- Every alternate in `AI_FALLBACK_PROVIDERS` (or the default order) that has a key and an `AI_MODEL_<PROVIDER>` is tried in order on provider errors, timeouts or empty answers. If all fail, the built-in rule engine answers (never a hard error), the quota unit is refunded, and provider/budget/rate limits still apply.
- Per-provider models: `AI_MODEL_<PROVIDER>` (e.g. `AI_MODEL_GEMINI`, `AI_MODEL_GROQ`, `AI_MODEL_OPENROUTER`) override `AI_MODEL` for that gateway; plan tiers `AI_MODEL_FREE/PRO/BUSINESS` still override `AI_MODEL` per plan for the primary. `AI_ENABLED=false` is the global kill switch.
- Vision/bill extraction can use a different free provider/model from chat: `AI_VISION_PROVIDER` + `AI_VISION_MODEL` (key read from `AI_VISION_API_KEY` or `<PROVIDER>_API_KEY`); text/CSV bills use the deterministic parser and need no model.
- `AI_PROVIDER=heuristic` is the offline deterministic planner used by `npm test` and `npm run eval:ai`; it speaks the same tool-calling protocol, so CI needs no keys.

### Phases delivered
- **Phase 1 - LLM agent loop:** `POST /api/v1/ai/chat` and SSE `POST /api/v1/ai/chat/stream` with a strict-schema tool registry (~20 tools), max steps/timeout, compact self-describing tool envelopes (period/currency/timezone/as_of), errors-as-data, role gating (owner/admin/manager; profit & cost tools gated), server-side tenant context, prompt-injection/write-request guards, conversation search/rename/delete, feedback, usage meter and per-plan quotas/rate limits/budget alarms.
- **Phase 2 - Chat UI:** streaming with stop/regenerate, live tool chips, KPI cards/table/chart rendering, citations, follow-ups, reasoning, role-aware prompts, usage meter, friendly error codes and fallback labels.
- **Phase 3 - Golden-set eval:** 84 questions across sales/stock/orders/multi-step/ambiguous/no-data/out-of-scope/adversarial/knowledge in English and Hinglish, with a decoy tenant for leak checks. `npm run eval:ai` enforces thresholds (tool accuracy, numeric correctness, groundedness, refusal, zero leaks) and writes `evals/reports/latest.json`. `npm run eval:ai:live` runs the same set against your configured provider.
- **Phase 4 - Hybrid RAG:** migrations `010_ai_rag.sql`; help articles (global) plus product/customer notes (tenant-scoped) are indexed with content-hash diffing, embedding-model checks, delete/archive cleanup triggers and `npm run rag:backfill`. Retrieval fuses lexical matching, Postgres full-text search and vector cosine similarity with RRF; the tenant filter is applied inside SQL. If the Postgres `vector` extension is available it is used automatically, otherwise embeddings are stored as JSONB arrays and cosine similarity is computed in Node - no extension required. Local hashed embeddings work with no key; set `AI_EMBEDDING_PROVIDER=provider` + model/base URL/key for semantic embeddings. `search_knowledge` falls back to keyword search if retrieval fails.
- **Phase 5 - Proactive insights:** `GET /api/v1/ai/digest` (daily workspace digest: sales vs last month, profit, receivables, low/dead stock, reorders, anomalies, top product/customer, 7-day sparkline), `GET /api/v1/ai/why` and the `explain_change` chat tool (order-volume vs average-order-value decomposition plus top product drivers), and anomaly narratives. Surfaced on `/ai/insights`.
- **Phase 6 - Documents & vision with review:** migration `011_ai_documents.sql`; `/ai/documents` lets you paste bill text, upload CSV/text (deterministic parser) or upload an image/PDF (optional vision model configured with `AI_VISION_*`). Extracted lines are matched to catalog products by SKU/name, every field is editable, and nothing changes until confirmation: "Receive stock" posts `PURCHASE_IN` movements through the normal inventory transaction, "Create order" calls the normal order service, "Save without changes" only stores the draft. Confirms/discards are recorded in `ai_action_audit`. Raw files are never stored; uploads are capped at 5 MB.
- **Phase 7 - Forecast engine upgrade:** `src/modules/ai/forecast.js` compares damped ETS with weekday seasonality, Holt damped trend, Croston-SBA (intermittent demand), seasonal naive and moving average on a 14/7-day holdout, selects the lowest WAPE, reports MAE/RMSE/MAPE/sMAPE/MASE/coverage, produces 80% & 95% residual-based prediction intervals that widen with the horizon, and computes statistical safety stock `ceil(max(reorderLevel, z * sigmaDaily * sqrt(leadTimeDays)))` (`AI_FORECAST_LEAD_TIME_DAYS`, `AI_FORECAST_SERVICE_LEVEL`). Existing response fields are preserved.

### Database migrations
| Migration | Purpose |
|---|---|
| `009_ai_agent.sql` | AI conversations/messages, usage tracking, budget ledger |
| `010_ai_rag.sql` | Hybrid knowledge index, optional pgvector column, product/customer cleanup triggers |
| `011_ai_documents.sql` | Extracted document drafts, review state and AI action audit log |

Tests: `tests/aiAgent.test.js`, `tests/aiRag.test.js`, `tests/aiEval.test.js`, `tests/aiInsights.test.js`, `tests/aiDocuments.test.js`, `tests/aiForecast.test.js`.

## Remaining / Coming Later
- Payments recording, Settings expansion (dynamic UI capability toggles), Reports/CSV exports, Suppliers & Purchase Orders, Notifications/Audit logs, and E2E Playwright tests.
- **Security reminder (F0):** Rotate any previously committed/shared credentials (SMTP App Password, Google OAuth secret, DB password, `JWT_SECRET`) before deploying. Never commit or zip `.env`.
