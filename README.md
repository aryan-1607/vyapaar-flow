# VyaparFlow — Multi-tenant Order & Inventory SaaS

## Running Locally

### Backend
```bash
cd backend
cp .env.example .env   # fill DATABASE_URL and a long random JWT_SECRET
npm install
npm run migrate        # applies migrations 001 through 006
npm run dev            # http://localhost:4000
npm test               # Jest integration tests (requires PostgreSQL)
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

## Remaining / Coming Later
- Payments recording, Settings expansion (dynamic UI capability toggles), Reports/CSV exports, Suppliers & Purchase Orders, Notifications/Audit logs, and E2E Playwright tests.
- **Security reminder (F0):** Rotate any previously committed/shared credentials (SMTP App Password, Google OAuth secret, DB password, `JWT_SECRET`) before deploying. Never commit or zip `.env`.
