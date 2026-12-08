import type { IncomingMessage, ServerResponse } from 'node:http';
import { defaultRateLimiter, type InMemoryRateLimiter } from './draftService';
import {
  extractBearerToken,
  verifyFirebaseIdToken,
  type TokenVerifyResult,
} from './firebaseTokenVerify';
import {
  checkDualRateLimit,
  getSingleHeader,
  isSameOriginHeaders,
  loadFirebaseProjectId,
  MAX_API_BODY_BYTES,
} from './httpSecurity';
import { securityAudit } from './securityAudit';

export type ServerlessRequest = IncomingMessage & { body?: unknown };

export interface GuardOptions {
  projectId?: string;
  verifyToken?: (token: string, projectId: string) => Promise<TokenVerifyResult>;
  rateLimiter?: InMemoryRateLimiter;
}

export const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

export function applyApiHeaders(res: ServerResponse): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Vary', 'Origin');
}

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  applyApiHeaders(res);
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function getClientIp(req: IncomingMessage): string {
  const realIp = getSingleHeader(req.headers, 'x-real-ip').trim();
  if (realIp) return realIp;
  const forwarded = getSingleHeader(req.headers, 'x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || 'unknown';
}

async function readJsonBody(
  req: ServerlessRequest,
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string }> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') {
      const serializedSize = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
      if (serializedSize > MAX_API_BODY_BYTES) {
        return {
          ok: false,
          status: 413,
          error: 'Request body exceeds maximum allowed size (24 KB).',
        };
      }
      return { ok: true, data: req.body };
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_API_BODY_BYTES) {
        return {
          ok: false,
          status: 413,
          error: 'Request body exceeds maximum allowed size (24 KB).',
        };
      }
      try {
        return { ok: true, data: JSON.parse(req.body) as unknown };
      } catch {
        return { ok: false, status: 400, error: 'Malformed JSON body.' };
      }
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_API_BODY_BYTES) {
        settled = true;
        resolve({
          ok: false,
          status: 413,
          error: 'Request body exceeds maximum allowed size (24 KB).',
        });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: false, status: 400, error: 'Request body is required.' });
        return;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          resolve({ ok: false, status: 400, error: 'Malformed JSON body.' });
          return;
        }
        resolve({ ok: true, data: parsed });
      } catch {
        resolve({ ok: false, status: 400, error: 'Malformed JSON body.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'Could not read request body.' });
    });
  });
}

/**
 * Shared guard for Vercel serverless POST endpoints (/api/draft, /api/explain).
 * Reuses lib/httpSecurity so Express and Vercel enforce identical policies.
 */
export async function guardAuthenticatedPost(
  req: ServerlessRequest,
  res: ServerResponse,
  route: string,
  options: GuardOptions = {},
): Promise<{ uid: string; body: unknown; forceLocal: boolean } | null> {
  const method = (req.method || 'GET').toUpperCase();
  const ip = getClientIp(req);

  if (method === 'OPTIONS') {
    if (!isSameOriginHeaders(req.headers)) {
      securityAudit.record({
        action: 'api_origin_rejected',
        outcome: 'blocked',
        route,
        method,
        actorId: ip,
        statusCode: 403,
        reason: 'cross_origin_preflight',
      });
      sendJson(res, 403, { error: 'Cross-origin requests are not permitted.' });
      return null;
    }
    applyApiHeaders(res);
    res.statusCode = 204;
    res.end();
    return null;
  }

  if (method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return null;
  }

  if (!isSameOriginHeaders(req.headers)) {
    securityAudit.record({
      action: 'api_origin_rejected',
      outcome: 'blocked',
      route,
      method,
      actorId: ip,
      statusCode: 403,
      reason: 'origin_mismatch',
    });
    sendJson(res, 403, { error: 'Cross-origin requests are not permitted.' });
    return null;
  }

  const contentType = getSingleHeader(req.headers, 'content-type').toLowerCase();
  if (!contentType.includes('application/json')) {
    securityAudit.record({
      action: 'api_content_type_rejected',
      outcome: 'blocked',
      route,
      method,
      actorId: ip,
      statusCode: 415,
      reason: 'unsupported_media_type',
    });
    sendJson(res, 415, { error: 'Content-Type must be application/json.' });
    return null;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    securityAudit.record({
      action: 'api_auth_rejected',
      outcome: 'blocked',
      route,
      method,
      actorId: ip,
      statusCode: 401,
      reason: req.headers.authorization === undefined ? 'missing_token' : 'malformed_header',
    });
    sendJson(res, 401, { error: 'Authentication required. Please sign in and try again.' });
    return null;
  }

  const verify = options.verifyToken ?? verifyFirebaseIdToken;
  const projectId = options.projectId ?? FIREBASE_PROJECT_ID;
  const verified = await verify(token, projectId);
  if (!verified.ok) {
    securityAudit.record({
      action: 'api_auth_rejected',
      outcome: 'blocked',
      route,
      method,
      actorId: ip,
      statusCode: 401,
      reason: verified.reason,
    });
    sendJson(res, 401, { error: 'Authentication required. Please sign in and try again.' });
    return null;
  }

  const limiter = options.rateLimiter ?? defaultRateLimiter;
  const rate = checkDualRateLimit(limiter, verified.claims.uid, ip);
  if (!rate.allowed) {
    securityAudit.record({
      action: 'api_rate_limited',
      outcome: 'blocked',
      route,
      method,
      actorId: verified.claims.uid,
      statusCode: 429,
    });
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    sendJson(res, 429, {
      error: `Too many requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
    });
    return null;
  }

  const parsedBody = await readJsonBody(req);
  if (!parsedBody.ok) {
    securityAudit.record({
      action: parsedBody.status === 413 ? 'api_payload_too_large' : 'api_malformed_json',
      outcome: 'blocked',
      route,
      method,
      actorId: verified.claims.uid,
      statusCode: parsedBody.status,
    });
    sendJson(res, parsedBody.status, { error: parsedBody.error });
    return null;
  }

  return {
    uid: verified.claims.uid,
    body: parsedBody.data,
    forceLocal: getSingleHeader(req.headers, 'x-credflow-local-only') === '1',
  };
}
