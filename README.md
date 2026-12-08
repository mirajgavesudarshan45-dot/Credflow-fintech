# CredFlow – Get Paid On Time

**Positioning:** AI Receivables Intelligence & MSME Payment-Rights Copilot  
**Hackathon:** Hack2skill (H2S) – Build Smarter Ecosystems  
**Chosen Vertical:** INDUSTRIES (Industrial / Business Environment)  
**Tagline:** Track Invoices. Predict Payments. Protect Cash Flow.  
**Live Public Application URL:** https://ais-pre-oeww22gerhhzyybti3tkdp-915691124777.asia-northeast1.run.app

CredFlow helps Indian MSMEs know who owes them money, which payments are at risk, what action to take today, and how to protect their working capital. It runs a complete end-to-end financial operations pipeline — **Business Data → Validated Financial Engine → Explainable 5-Factor Risk Analysis → 90-Day Cash-Flow Forecast → Prioritized Action Queue → Human-Approved Collection → Recorded Outcome → Walk-Forward Evaluation** — with verified Google sign-in, strictly isolated per-user Firestore workspaces, an isolated fictional Demo Mode sandbox, and server-side Gemini AI drafting/explanations that gracefully fall back to deterministic templates when no API key is configured.

**Latest Verified Highlights (Dec 2026):**
- **9-Section Fintech Workspace:** Overview, Invoices, Buyers, Collection Intelligence, Cash-Flow Forecast, Payment Rights, AI Assistant, Reports & Evidence Index, and Settings (with responsive mobile bottom bar + "More" drawer).
- **Verified RBI Bank Rate Reference:** `6.25% p.a.` effective **4 December 2026** (Source: Reserve Bank of India MPC Dec 2–4, 2026, `rbi.org.in`), fully configurable in Settings (`3× = 18.75% p.a.` Section 16 compound monthly estimate).
- **Walk-Forward Prediction Backtest:** Strictly causal evaluation comparing CredFlow's EWMA (`α = 0.5`) + damped OLS trend slope against a simple arithmetic historical-mean baseline (MAE, RMSE, ±5-day hit rate) — with explicit insufficient-data warnings.
- **Persistent Outcomes & Evidence Index:** Follow-up schedules, buyer responses, payment receipts, and supporting document metadata (POs, Delivery Challans, GRN acceptance records, UTR proofs, dispute notes) are persisted privately per user in Firestore and automatically embedded in printable PDF Case Packs.
- **Isolated Demo Mode Sandbox:** Explore Rahul Patil's fictional 9-buyer dataset without ever modifying or overwriting your real account ledger, with one-click reset and exit.
- **Automated Test Suite:** **50/50 tests passing** across 4 Vitest suites (`engine.test.ts`, `intelligence-and-security.test.ts`, `csv-templates-draft.test.ts`, `explain.test.ts`).

---

## 1. Real-World Problem

According to India's **Economic Survey 2025–26**, approximately **₹8.1 lakh crore** is locked up in delayed B2B payments owed to Indian MSMEs. While the **MSMED Act, 2006** (Sections 15–18) and **Income Tax Act Section 43B(h)** provide statutory payment timelines, interest protections, and buyer tax-deduction incentives, most MSME owners struggle because they:

- Do not know exact statutory due dates (15-day default or 45-day cap with written agreement).
- Cannot accurately compute compound monthly interest (`3 × RBI Bank Rate`).
- Hesitate to chase large buyers for fear of damaging long-term relationships.
- Lack visibility into when buyers will *actually* pay versus invoice due dates.
- Get blindsided by salary, rent, or GST cash-flow shortfalls.
- Cannot quickly assemble structured evidence or legally accurate demand notices when clients stay silent past 30 days.

## 2. Target Audience

- Indian micro, small, and medium **manufacturers, service providers, and suppliers** (modeled on Rahul Patil's CNC machining workshop in Talegaon MIDC, Pune).
- Small business founders, accounts teams, and finance operators exporting invoices from Tally, Zoho Books, Busy, or Excel — or managing invoices directly inside CredFlow.

## 3. Proposed Solution

CredFlow unifies five core workflows in a calm, high-contrast light fintech SaaS interface:

1. **Full Invoice & Payment Lifecycle:** Add, edit, and delete invoices; record **partial or full payments** with payment mode (`NEFT`, `RTGS`, `UPI`, `Cheque`, `Cash`) and UTR reference history; duplicate invoice number prevention; formula-safe CSV import/export (up to 5,000 rows, ≤ 2 MB).
2. **Deterministic Payment Delay Prediction:** Uses an **Exponentially Weighted Moving Average (EWMA, α = 0.5)** over chronological paid invoices with a single damped OLS linear trend adjustment (only when ≥ 3 paid invoices exist). Clearly states **preliminary / low confidence** when customer history is missing — never fabricates accuracy percentages.
3. **90-Day Cash-Flow Forecasting & Scenarios:** Separates **actual** ledger balances from **estimated** incoming collections and scheduled fixed outflows (salaries, GST, rent). Includes interactive **Best-Case**, **Expected (EWMA baseline)**, and **Worst-Case stress test** curves, shortfall detection, recovery invoice suggestions, and a **What-If Simulator**.
4. **AI Collection Assistant & Context Explanations:**
   - Ranks the top 5 priority buyers to chase today with expandable factor breakdowns and a **Relationship Guard** (>30% portfolio exposure capped at Stage 3 to protect key accounts).
   - Drafts polite, editable reminders across **5 escalation stages × 3 languages (English, Hindi, Marathi) × 2 channels (WhatsApp, Email)** via `POST /api/draft` with numeric output verification and 30 verified local fallback templates.
   - Provides on-demand plain-language explanations of **portfolio cash-flow trends** and **buyer payment risks** via `POST /api/explain` with suggested follow-up cadences and deterministic fallbacks.
   - **Never sends messages automatically** without explicit user review and action.
5. **>30-Day Legal Demand Notice & Case Packs:**
   - Triggers when an undisputed balance is overdue **more than 30 days** (`daysLate > 30`), with automatic non-response detection (≥ 7 days without response after a logged reminder).
   - Displays a transparent breakdown of **Indian Constitutional principles** (Articles 19(1)(g), 21, 300A, 38 & 39A — accurately clarifying that Fundamental Rights operate against the State while private B2B recovery relies on statutory law) alongside gated **MSMED Act**, **Income Tax Act Sec. 43B(h)**, **Indian Contract Act**, **CPC Order XXXVII / Commercial Courts Act**, and **Limitation Act** references.
   - Supports editable drafts in English, Hindi, and Marathi; print/PDF sheet for Registered/Speed Post AD; email (`mailto:`), WhatsApp (`wa.me`), `.txt` download, copy, and local dispatch/response tracking (`drafted`, `sent_awaiting_response`, `buyer_responded`, `escalated`).

---

## 4. Architecture

```text
├── server.ts                  # Express backend (port 3000): /api/health, /api/draft, /api/explain + Vite/dist
├── lib/
│   ├── engine/                # Pure, deterministic TypeScript financial engines (no React, no Date.now())
│   │   ├── types.ts           # Domain types (Invoice, PaymentRecord, BuyerSummary, ForecastScenarios, etc.)
│   │   ├── dateUtils.ts       # ISO calendar arithmetic, INR formatting
│   │   ├── dueDate.ts         # MSMED Sec. 15 due dates (15d default / 45d cap) & delay calculation
│   │   ├── interest.ts        # MSMED Sec. 16 compound monthly interest (3 × RBI Bank Rate)
│   │   ├── tax43bh.ts         # Income Tax Act Sec. 43B(h) buyer tax-deduction estimate before 31 March
│   │   ├── eligibility.ts     # Strict gating for Udyam registration, enterprise tier & activity
│   │   ├── predict.ts         # EWMA (α = 0.5) + damped OLS trend payment delay predictor
│   │   ├── risk.ts            # Normalized 0–100 operational buyer risk score & explainable reasons
│   │   ├── ladder.ts          # 5-stage escalation ladder + >30% exposure Relationship Guard
│   │   ├── ageing.ts          # 0–15, 16–45, 46–90, 90+ ageing buckets & average collection period
│   │   ├── forecast.ts        # 90-day daily cash-flow forecast + Best/Baseline/Worst-case scenarios
│   │   ├── queue.ts           # Priority collection queue ranking engine
│   │   ├── whatif.ts          # Interactive cash-flow recovery simulator
│   │   ├── health.ts          # 0–100 internal business health indicator (not an official credit rating)
│   │   ├── legalNotice.ts     # >30d trigger, non-response detector, law analysis & EN/HI/MR notice generator
│   │   ├── invoiceActions.ts  # Pure create/edit/delete invoice & partial/full payment recording
│   │   └── index.ts           # Portfolio orchestrator (analyzePortfolio) & smart daily summary
│   ├── csv.ts                 # PapaParse CSV validator (`.csv` only, ≤ 2 MB, ≤ 5,000 rows)
│   ├── templates.ts           # 30 verified reminder templates (5 stages × 3 languages × 2 channels)
│   ├── validation.ts          # Strict Zod schemas, text sanitizer & AI numeric output verifier
│   ├── draftService.ts        # Server-side Gemini REST (fetch), IP rate limiter & bounded cache
│   ├── explainService.ts      # Server-side AI context explanations + deterministic fallback
│   ├── storage.ts             # Zod-validated browser localStorage persistence with safe recovery
│   └── sampleData.ts          # Realistic 9-buyer Pune CNC workshop sample dataset
├── src/
│   ├── App.tsx                # SPA router, state orchestration, error boundary & JSON backup export
│   ├── components/            # Layout, CredFlowLogo, CashFlowChart, InvoiceFormModal, ReminderDrawer, WhatIfSimulator, WelcomeCard, Toast
│   └── pages/                 # TodayPage, InvoicesPage, BuyersPage, SettingsPage, AboutPage, CasePackPage, LegalNoticePage
└── tests/                     # Vitest unit & workflow test suites
```

---

## 5. Business Logic Highlights

- **Statutory Due Date (MSMED Act Sec. 15):** Defaults to `15 days` from acceptance date without a written agreement; caps written credit agreements at `45 days` (`cappedByLaw = true`).
- **Compound Monthly Interest (MSMED Act Sec. 16):** `outstanding × ((1 + (3 × bankRate / 12))^(daysLate / 30.4167) − 1)`. Strictly withheld (`interest = 0`) when the supplier is unregistered or a trading enterprise.
- **Section 43B(h) Tax Lever:** Estimates buyer corporate tax deduction timing impact on overdue undisputed balances for eligible Micro & Small manufacturing/service suppliers ahead of the next 31 March.
- **EWMA Payment Delay Prediction:** `EWMA_t = 0.5 × delay_t + 0.5 × EWMA_{t-1}` with a damped `+0.5 × slope` 1-step projection only when `paidInvoiceCount >= 3`. Confidence bands: `low` (`<3`), `medium` (`3–5`), `high` (`≥6`).
- **Cash-Flow Scenarios:**
  - *Best Case:* Upcoming invoices paid on due date; overdue invoices cleared in 2 days.
  - *Expected Baseline:* Historical EWMA + damped trend collection timing.
  - *Worst Case:* Each buyer slips an extra `max(10 days, +50% of predicted delay)`.
  - Disputed invoices are always excluded from guaranteed inflows and tracked separately.

---

## 6. AI Integration & Safeguards

- **Server-Side Only:** `GEMINI_API_KEY` is read exclusively in `server.ts` and never exposed to the browser bundle.
- **Endpoints:**
  - `GET /api/health` — Liveness & AI mode status (`ai-with-template-fallback` vs `template-only`).
  - `POST /api/draft` — Generates personalized EN/HI/MR payment reminders; verifies every numeric token in the AI output against supplied engine facts, blocks HTML/URLs, enforces a 150-word cap, and strictly enforces eligibility gating.
  - `POST /api/explain` — Explains deterministic buyer risk or portfolio cash-flow trends in plain business language (`summary`, `recommendedAction`, `followUpInterval`).
- **Resilience & Limits:** 10-second `AbortController` timeout per Gemini call, in-memory IP rate limiting (`10 req/min/IP`), bounded response caching, strict Zod `.strict()` schemas rejecting unknown fields, and automatic deterministic fallback on missing key, timeout, API error, or failed validation.

---

## 7. Technology Stack

- **Frontend:** React 19, TypeScript (strict mode), Tailwind CSS v4, Recharts, Lucide React
- **Backend:** Node.js, Express, `tsx` (dev middleware with Vite 8; static `dist/` serving in production)
- **Validation & Parsing:** Zod, PapaParse
- **AI:** Gemini REST API via native server-side `fetch`
- **Testing:** Vitest + `@vitest/coverage-v8`

---

## 8. Installation & Local Development

```bash
npm install
cp .env.example .env
# Optionally set GEMINI_API_KEY inside .env
npm run dev
```

Open `http://localhost:3000` and click **Try with sample data** to explore the full 9-buyer ledger immediately, or click **Add invoice** / **Upload CSV** on the Invoices page.

### Environment Variables (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional | Server-side Gemini API key for AI message polishing and trend explanations. App runs cleanly with deterministic template fallbacks if omitted. |
| `FIREBASE_PROJECT_ID` | Optional | Overrides `projectId` from `firebase-applet-config.json` when verifying Firebase ID tokens on `/api/*`. |

### Available Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000
- `npm run build` — Build production bundle into `dist/`
- `npm run start` — Serve production build with Express (`node server.ts`)
- `npm run lint` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run all Vitest unit, security & workflow tests
- `npm run test:coverage` — Run tests with v8 code coverage report
- `npm run check` — Run `tsc --noEmit && vitest run`

---

## 9. Deployment Instructions

### Option A: Deploy to GitHub + Vercel (Recommended)

1. **Push to GitHub:**
   ```bash
   git init
   git add .
   git commit -m "Initial CredFlow release"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
   *(Verify `.env` is never committed—`.gitignore` excludes all `.env*` files except `.env.example`.)*
2. **Import into Vercel:**
   - Open [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
   - Vercel automatically detects `vercel.json` (`framework: vite`, `outputDirectory: dist`, SPA rewrites, security headers, and serverless functions in `/api/health.ts`, `/api/draft.ts`, `/api/explain.ts`).
3. **Set Environment Variables in Vercel (Project → Settings → Environment Variables):**
   - `GEMINI_API_KEY` *(optional — enables AI drafting/explanations; deterministic templates work without it)*.
   - `FIREBASE_PROJECT_ID` *(optional — defaults to `projectId` inside `firebase-applet-config.json`)*.
4. **Authorize your Vercel domain in Firebase Auth (required for Google Sign-In):**
   - Go to **Firebase Console → Authentication → Settings → Authorized domains**.
   - Add your deployed domain (e.g., `your-app.vercel.app` and any custom domain).
5. **Verify:** Visit `https://<your-app>.vercel.app/api/health` (`{"status":"ok",...}`) and test Google Sign-In.

### Option B: Node.js / Cloud Run (`server.ts`)

1. Build the frontend bundle: `npm run build`
2. Set `NODE_ENV=production` and (optionally) `GEMINI_API_KEY` in your hosting provider's secret manager.
3. Start the server on port `3000` (or `process.env.PORT`): `npm run start`.
4. Verify health at `GET /api/health`.

---

## 10. Assumptions & Limitations

- **Per-User Cloud Storage:** Signed-in accounts store invoices, payment records, reminders, legal notices, follow-ups, and evidence metadata privately under `/users/{uid}` in Google Cloud Firestore with hardened security rules (`firestore.rules`). An isolated in-memory **Demo Mode** lets you explore sample data without touching your real account.
- **Single-Instance Rate Limiting:** The in-memory rate limiter protects each Node.js process / serverless container instance; for multi-instance production scale, pair it with Redis or edge rate limiting.
- **No Automatic Transmission:** Email, WhatsApp, and Legal Demand Notices open in the user's own client or print dialog after manual review; CredFlow does not silently auto-send messages or registered post.
- **Security & Rules Review:** Review `SECURITY.md` and `firestore.rules` before onboarding live customer accounts.
- **Informational Estimates Only:** All statutory due dates, Section 16 interest estimates, Section 43B(h) tax impacts, health scores, and legal notice templates are informational tools and **not** formal credit ratings, tax advice, or legal counsel. Verify current law and actual Udyam eligibility with a qualified Chartered Accountant or advocate before issuing legal notices.
