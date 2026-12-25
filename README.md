<div align="center">

<img src="frontend/public/logo-dark.png" alt="VyaparFlow Logo" width="96" />

# VyaparFlow

**AI-Augmented Multi-Tenant Order & Inventory Management SaaS**

Orders, inventory, customers, invoices, and an LLM-powered business assistant in one isolated, production-hardened workspace.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-vyapaar--flow--phi.vercel.app-000000?style=for-the-badge&logo=vercel)](https://vyapaar-flow-phi.vercel.app)
[![API Status](https://img.shields.io/badge/API-Live%20on%20Render-46E3B7?style=for-the-badge&logo=render)](https://vyapaar-flow.onrender.com/health)
[![Tests](https://img.shields.io/badge/Tests-168%2F168%20Passing-22C55E?style=for-the-badge&logo=jest)](tests/)
[![Security](https://img.shields.io/badge/Security-Arcjet%20%2B%20Sentry%20%2B%20CodeQL-6366F1?style=for-the-badge)](src/middlewares/security.js)

[Live App](https://vyapaar-flow-phi.vercel.app) · [API Health](https://vyapaar-flow.onrender.com/health) · [Screenshots](#-screenshots--demo) · [Architecture](#-architecture) · [Local Setup](#-running-locally)

</div>

---

## Screenshots & Demo

> Replace the placeholder paths below with your own screenshots/GIFs (put them in `docs/screenshots/`) or link your YouTube/Loom demo video.

### 🎥 Demo Video
- **[Watch full walkthrough video (Google Drive)](https://drive.google.com/file/d/1hEDIHxiE2n0fhHlzc-4gOrFvlDMzLaxD/view?usp=drivesdk)**

### 🖼️ Preview

| Landing Page (Light / Dark) | Dashboard & KPIs |
|---|---|
| ![Landing Page](docs/screenshots/landing.jpg) | ![Dashboard](docs/screenshots/dashboard.jpg) |

| AI Assistant (Streaming + Tool Calls) | AI Insights & Demand Forecasting |
|---|---|
| ![AI Chat](docs/screenshots/ai-chat.jpg) | ![AI Insights](docs/screenshots/ai-insights.jpg) |

| Inventory & Stock Ledger | Orders & Print-Ready Invoice |
|---|---|
| ![Inventory](docs/screenshots/inventory.jpg) | ![Invoice](docs/screenshots/invoice.jpg) |

---

## Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| V[Vercel Frontend<br/>React + Vite]
    V -->|REST + SSE<br/>Bearer JWT + HttpOnly Cookie| R[Render API<br/>Node.js + Express]
    R --> AJ[Arcjet LIVE<br/>Shield WAF · Bot · Rate Limit]
    R --> DB[(Neon PostgreSQL<br/>Shared DB · tenant_id Isolation)]
    R --> BR[Brevo HTTP API<br/>OTP · Reset · Invites]
    R --> AI[LLM Failover Chain<br/>Groq → Gemini → OpenRouter]
    R --> SN[Sentry<br/>Real-time Errors]
    BS[Better Stack<br/>Uptime 24/7] -.->|/health every 3m| R
```

---

## Key Features

### 1. Multi-Tenancy & RBAC
- **Strict Tenant Isolation**: Shared PostgreSQL database with `tenant_id` on every table. `req.tenantId` is extracted **solely** from the verified JWT — never from request body, query, or params.
- **Role-Based Access Control**: `owner`, `admin`, `manager`, `staff`, and `viewer` roles enforced server-side via `authorize()`.
- **Team Management**: Email invitations (`/accept-invite`), role updates, activate/deactivate, remove user, and last-owner protection.
- **Cross-Tenant Tests**: Automated Jest/Supertest suite verifying Tenant A can never access Tenant B's data.

### 2. Core Order & Inventory SaaS
- **Products**: Full CRUD, per-tenant unique SKU, search, filters, server-side pagination, soft delete/archive.
- **Inventory**: Immutable `stock_movements` ledger, manual adjustments, low-stock alerts, and transaction-safe stock updates to prevent negative stock and race conditions.
- **Customers**: CRUD, search, pagination, order history.
- **Orders & Invoices**: Status lifecycle, immutable price snapshots, print/PDF-ready invoices with tax breakup and watermarks for cancelled/returned orders.
- **Dashboard**: KPI cards, sales trends, top products, low-stock alerts, and recent orders (tenant-timezone aware).
- **Theming**: Light and dark mode with adaptive `BrandLogo` and favicons.

### 3. AI Suite (Brain + Deterministic Tools)
> Every number shown in chat, insights, or documents comes from tenant-scoped SQL/statistical tools. The LLM only selects tools, explains results, and drafts actions.

- **Multi-Provider Failover**: Supports Groq, Gemini, OpenRouter, OpenAI, and Anthropic through one adapter with automatic failover and a deterministic offline fallback.
- **Streaming Agent Loop**: `POST /api/v1/ai/chat/stream` (SSE) with ~20 strict-schema tools, role gating, prompt-injection guards, usage quotas, rate limits, and budget alarms.
- **Hybrid RAG**: Combines lexical matching, Postgres FTS, and vector cosine similarity with RRF (`010_ai_rag.sql`).
- **Demand Forecasting**: Holdout backtest selecting the lowest-WAPE model across damped ETS with weekday seasonality, Holt damped trend, Croston-SBA, seasonal naive, and moving average, with 80%/95% prediction intervals and statistical safety stock.
- **Document / Bill Extraction**: Paste text, upload CSV, or upload images/PDFs; matched against catalog products with mandatory human confirmation before posting stock or creating orders.
- **Golden-Set Evaluation**: 84-question English/Hinglish eval suite (`npm run eval:ai`) checking tool accuracy, numeric correctness, groundedness, refusals, and zero cross-tenant leaks.

### 4. Production Security & Monitoring
- **Headers**: Helmet configured with strict **CSP**, **HSTS** (preload), **X-Frame-Options: DENY**, **Referrer-Policy**, **X-Content-Type-Options: nosniff**, **X-Permitted-Cross-Domain-Policies: none**, plus explicit **Permissions-Policy**.
- **WAF & Rate Limiting**: **Arcjet (`LIVE`)** Shield WAF, bot detection, and token-bucket rate limiting + per-route sliding-window auth limiters.
- **Auth Hardening**: Short-lived access JWTs (`15m`), rotating `httpOnly` refresh cookies (`7d`), `token_version` invalidation on password/role/deactivation/logout-all, Google OAuth with `state` nonce CSRF binding, and email OTP verification.
- **CSRF & Validation**: `Origin`/`Referer` check on cookie-authenticated writes, `joi` validation on inputs, and parameterized SQL (`pg`).
- **Observability & Supply Chain**: **Sentry** real-time error tracking, **Better Stack** 24/7 uptime monitoring, **GitHub Dependabot**, and **CodeQL**.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite, Tailwind CSS, React Router, Lucide Icons, Vercel |
| **Backend** | Node.js, Express, PostgreSQL (`pg`), Joi, JWT, Bcrypt, Helmet, Render |
| **Database** | Neon PostgreSQL (12 SQL migrations) |
| **AI** | Groq, Google Gemini, OpenRouter, custom SSE agent loop + hybrid RAG |
| **Email** | Brevo HTTP API (Resend & SMTP fallback supported) |
| **Security & Ops** | Arcjet, Sentry, Better Stack, GitHub Dependabot & CodeQL |
| **Testing** | Jest, Supertest, Vitest (15 suites / 168 tests passing) |

---

## Running Locally

### Backend
```bash
cp .env.example .env   # set DATABASE_URL and a long random JWT_SECRET
npm install
npm run migrate        # applies migrations 001 through 012 (idempotent)
npm run dev            # http://localhost:4000
npm test               # Jest integration tests (15 suites, 168 tests)
npm run eval:ai        # 84-question golden-set eval (offline heuristic planner)
npm run rag:backfill   # build the hybrid RAG knowledge index
```

### Optional: Seed 6 Months of Demo Data
```bash
npm run seed:demo -- you@company.com
```

### Frontend
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (proxies /api -> http://localhost:4000)
npm run build          # Production build
```

---

## Environment Variables

See [`.env.example`](.env.example) for the complete list. Key variables:

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` locally, `production` on Render |
| `TRUST_PROXY` | `true` behind reverse proxies (Render / Railway / Nginx) |
| `DATABASE_URL` | PostgreSQL connection string (Neon / local) |
| `JWT_SECRET` | Long random secret for signing JWTs |
| `CORS_ORIGIN` / `FRONTEND_URL` / `API_URL` | Allowed frontend origin and callback URLs |
| `ARCJET_KEY` / `ARCJET_MODE` | Arcjet WAF, bot detection, and rate limiting (`LIVE` or `DRY_RUN`) |
| `SENTRY_DSN` | Real-time error monitoring DSN |
| `BREVO_API_KEY` / `BREVO_SENDER_EMAIL` | Transactional email (OTP, password reset, invites) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 credentials |
| `GROQ_API_KEY` / `GEMINI_API_KEY` / `OPENROUTER_API_KEY` | Free-tier LLM providers with automatic failover |

---

## Roadmap
- Full **शुद्ध हिंदी (Shuddh Hindi)** localization (`i18next`)
- Suppliers & Purchase Orders module
- 2FA (Authenticator app) for Owner/Admin accounts
- Dedicated Audit Log viewer & Billing/Plan limits UI
- E2E Playwright tests

---

## License

Built by **Aryan Sharma** — [GitHub](https://github.com/aryan-1607)
