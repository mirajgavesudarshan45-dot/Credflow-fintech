# CredFlow Security Architecture & Operations Guide

> **Scope note:** This document describes technical safeguards implemented inside the CredFlow web application. No software can guarantee zero vulnerabilities or legal compliance without independent penetration testing, operational controls, and qualified legal counsel.

## 1. Architecture & Trust Boundaries

- **Frontend:** React 19 + TypeScript (strict mode) SPA served by Express / Vite.
- **Authentication:** Firebase Authentication (Google Sign-In via `signInWithPopup`). Sessions are managed by the Firebase SDK; no custom password store or `localStorage` bearer tokens are used.
- **Database:** Per-user isolated Google Cloud Firestore Enterprise database (`ai-studio-credflowgetpaido-f727521a-0eda-4865-b3e2-e7b2f120a5a2`).
- **Backend Proxy (`server.ts`):** Express server handling `/api/health`, `/api/draft`, and `/api/explain`. The `GEMINI_API_KEY` secret exists only in server-side `process.env`.

## 2. Implemented Safeguards

| Control | Implementation |
|---|---|
| **API Authentication** | `POST /api/draft` and `POST /api/explain` require a valid Firebase Auth ID token (`Authorization: Bearer <jwt>`), cryptographically verified (`RS256`) against Google's official X.509 certificates (`lib/firebaseTokenVerify.ts`), checking `alg`, `kid` (with key-rotation refresh), `iss`, `aud`, `sub`, `exp`, `iat`, and `auth_time`. |
| **Business Data Isolation** | Every Firestore collection is scoped under `/users/{userId}/...` with a global deny-all fallback, `allow list: if false;` on `/users`, `isOwner(userId)` + `existing().ownerId == request.auth.uid` on reads/deletes, and `email_verified == true` + strict `affectedKeys().hasOnly(...)` on writes. Server-side AI caches are keyed by `SHA-256("uid:<verifiedUid>::...")`. |
| **API & Origin Protections** | Same-origin validation (supporting `X-Forwarded-Host`), `Vary: Origin`, `403` on cross-origin preflights/POSTs, `415` on non-JSON `Content-Type`, `405` on wrong HTTP methods, 24 KB body size cap, dual-key rate limiting (`uid` + trusted IP via `trust proxy = 1`), and strict Zod `.strict()` schemas rejecting unknown fields. |
| **AI & Gemini Protections** | Real buyer names are redacted with placeholders (`VALUED_BUYER` / `TARGET_BUYER`) before sending prompts to Gemini and restored locally. Output token generation is capped (`maxOutputTokens: 320`), requests have a 10 s timeout with 1 transient-5xx retry, deterministic fallback templates/summaries are always available, and **all financial/statutory math stays deterministic** in `lib/engine/*`. |
| **CSV Import & Export** | Uploads reject path traversal (`..`, `/`, `\`), null bytes, non-CSV MIME types, >2 MB files, >5,000 rows, and >30 columns. Leading spreadsheet formula characters (`=`, `+`, `-`, `@`, tab, CR) are stripped on import (`lib/csv.ts`) and neutralized with a leading `'` on export (`lib/csvExport.ts`). |
| **Security Headers** | `X-Content-Type-Options: nosniff`, `X-Permitted-Cross-Domain-Policies: none`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: no-store` on `/api/*`, plus production HSTS and restrictive CSP with `upgrade-insecure-requests`. |
| **Privacy-Safe Audit Logging** | `lib/securityAudit.ts` records auth rejections, origin/content-type blocks, rate-limit events, oversized payloads, and AI calls using an irreversible 16-char SHA-256 actor hash—never logging raw tokens, IPs, emails, buyer names, or invoice amounts. |

## 3. Backup & Recovery Procedure

1. **User-Initiated Exports:** Business owners can download a full JSON ledger backup anytime from **Settings** or **Reports**, plus formula-safe CSV reports (Buyer Risk, Ageing Buckets, Evidence Index).
2. **Cloud Managed Backups (Requires External GCP Setup):** Enable scheduled Firestore backups and Point-in-Time Recovery (PITR) in the Google Cloud Console for database `ai-studio-credflowgetpaido-f727521a-0eda-4865-b3e2-e7b2f120a5a2`.
3. **Recovery Drill:** Restore a test backup into a staging database quarterly and verify invoice counts, payment totals, and `firestore.rules` enforcement before pointing production traffic.

## 4. India DPDP Act Readiness Notes

- **Technical measures in place:** Per-user account isolation, PII redaction before external AI calls, Local-Only mode (disables external AI calls completely), JSON data export, and full workspace deletion from Settings.
- **Requires legal/operational review (not automatic legal compliance):** Formal privacy notice in plain English/regional languages, verifiable consent records, Data Protection Officer / grievance contact, breach-notification runbook, and vendor data-processing agreements.

## 5. Manual Production Configuration Checklist

- Store `GEMINI_API_KEY` only in the hosting secret manager (never commit `.env`).
- Replace the single-instance in-memory rate limiter (`lib/draftService.ts`) with Redis/Cloud Armor when scaling across multiple containers.
- Enable Firebase App Check and Google Cloud Audit Logs on the Firebase project.
- Review and harden `firestore.rules` before onboarding live multi-user enterprise teams (add an organization/RBAC collection if multiple employees share one business ledger).
- Periodically run `bun audit` and review the transitive `@grpc/grpc-js` advisory inside `firebase` (Node-only gRPC transport; not executed in the browser).
