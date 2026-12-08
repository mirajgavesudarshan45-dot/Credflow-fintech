import fs from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import path from 'node:path';
import type { InMemoryRateLimiter } from './draftService.ts';

export const MAX_API_BODY_BYTES = 24 * 1024; // 24 KB

export const PRODUCTION_CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

/**
 * Resolves the Firebase project ID from `FIREBASE_PROJECT_ID` env var or
 * `firebase-applet-config.json` (single source of truth for Express & Vercel).
 */
export function loadFirebaseProjectId(baseDirs: readonly string[] = []): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;

  const candidates = [
    ...baseDirs.map((dir) => path.resolve(dir, 'firebase-applet-config.json')),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(import.meta.dirname, '..', 'firebase-applet-config.json'),
  ];

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    } catch {
      // Try next candidate path
    }
  }
  return '';
}

/**
 * Safely reads a single string header value from Node's IncomingHttpHeaders.
 */
export function getSingleHeader(headers: IncomingHttpHeaders, name: string): string {
  const value = headers[name.toLowerCase()];
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] ?? '';
  return '';
}

/**
 * Verifies that requests carrying an `Origin` header match the effective host
 * (`X-Forwarded-Host` first hop or `Host`), blocking cross-origin browser abuse.
 */
export function isSameOriginHeaders(headers: IncomingHttpHeaders): boolean {
  const origin = getSingleHeader(headers, 'origin').trim();
  if (!origin) {
    // Non-browser same-host calls (health checks, integration tests) omit Origin
    return true;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = getSingleHeader(headers, 'x-forwarded-host').split(',')[0]?.trim();
    const rawHost = forwardedHost || getSingleHeader(headers, 'host').trim();
    if (!rawHost) return false;
    return originHost === rawHost.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Dual-key rate-limit check enforcing both per-verified-user (`uid`) and per-IP
 * ceilings to prevent both single-account spamming and multi-account flooding.
 */
export function checkDualRateLimit(
  limiter: InMemoryRateLimiter,
  uid: string,
  ip: string,
  nowMs?: number,
): { allowed: boolean; retryAfterSec: number } {
  const byUser = limiter.check(`uid:${uid}`, nowMs);
  if (!byUser.allowed) return byUser;
  return limiter.check(`ip:${ip}`, nowMs);
}
