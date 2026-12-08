import { createVerify } from 'node:crypto';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_TOKEN_LENGTH = 4096;
const CLOCK_SKEW_SEC = 300; // 5 minutes
const DEFAULT_CERT_TTL_MS = 60 * 60 * 1000; // 1 hour fallback
const CERTS_FETCH_TIMEOUT_MS = 5_000;

export interface VerifiedFirebaseToken {
  uid: string;
  emailVerified: boolean;
  authTime: number;
  issuedAt: number;
  expiresAt: number;
}

export type TokenVerifyResult =
  | { ok: true; claims: VerifiedFirebaseToken }
  | { ok: false; reason: string };

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface JwtPayload {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email_verified?: unknown;
}

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return DEFAULT_CERT_TTL_MS;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return DEFAULT_CERT_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds < 60) return DEFAULT_CERT_TTL_MS;
  return Math.min(seconds * 1000, 24 * 60 * 60 * 1000);
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CERTS_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(GOOGLE_CERTS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return cachedCerts;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return cachedCerts;
    }
    const entries = Object.entries(data as Record<string, unknown>).filter(
      (pair): pair is [string, string] =>
        typeof pair[0] === 'string' &&
        typeof pair[1] === 'string' &&
        pair[1].includes('BEGIN CERTIFICATE'),
    );
    if (entries.length === 0) return cachedCerts;
    cachedCerts = Object.fromEntries(entries);
    cachedCertsExpiresAt = now + parseMaxAgeMs(res.headers.get('cache-control'));
    return cachedCerts;
  } catch {
    return cachedCerts;
  } finally {
    clearTimeout(timer);
  }
}

export function clearCertCache(): void {
  cachedCerts = null;
  cachedCertsExpiresAt = 0;
}

/**
 * Extracts a raw Bearer token from an Authorization header without accepting
 * malformed schemes, embedded whitespace, or oversized strings.
 */
export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string' || authHeader.length > MAX_TOKEN_LENGTH) {
    return null;
  }
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(
    authHeader.trim(),
  );
  return match ? match[1] : null;
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) using Google's
 * published X.509 certificates (no IAM / service-account key required).
 *
 * Accepts an optional `getCerts` hook and `nowSec` timestamp for deterministic
 * unit testing without external network calls.
 */
export async function verifyFirebaseIdToken(
  token: string,
  projectId: string,
  options: {
    getCerts?: (forceRefresh?: boolean) => Promise<Record<string, string> | null>;
    nowSec?: number;
  } = {},
): Promise<TokenVerifyResult> {
  if (!projectId || typeof projectId !== 'string') {
    return { ok: false, reason: 'missing_project_id' };
  }
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    return { ok: false, reason: 'invalid_token_length' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, reason: 'malformed_jwt' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<JwtHeader>(headerB64);
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, reason: 'invalid_jwt_header' };
  }

  const payload = decodeBase64UrlJson<JwtPayload>(payloadB64);
  if (!payload) {
    return { ok: false, reason: 'invalid_jwt_payload' };
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.iss !== expectedIssuer) {
    return { ok: false, reason: 'invalid_issuer' };
  }
  if (payload.aud !== projectId) {
    return { ok: false, reason: 'invalid_audience' };
  }
  if (
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(payload.sub)
  ) {
    return { ok: false, reason: 'invalid_subject' };
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return { ok: false, reason: 'token_expired' };
  }
  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSec + CLOCK_SKEW_SEC
  ) {
    return { ok: false, reason: 'invalid_issued_at' };
  }
  const authTime =
    typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
      ? payload.auth_time
      : payload.iat;
  if (authTime > nowSec + CLOCK_SKEW_SEC) {
    return { ok: false, reason: 'invalid_auth_time' };
  }

  const loadCerts = options.getCerts ?? fetchGooglePublicCerts;
  let certs = await loadCerts(false);
  let certPem = certs?.[header.kid];

  // Key rotation fallback: refresh certificates once if kid is not in cache
  if (!certPem) {
    certs = await loadCerts(true);
    certPem = certs?.[header.kid];
  }
  if (!certPem) {
    return { ok: false, reason: 'unknown_signing_key' };
  }

  try {
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(signatureB64, 'base64url');
    const valid = verifier.verify(certPem, signature);
    if (!valid) {
      return { ok: false, reason: 'invalid_signature' };
    }
  } catch {
    return { ok: false, reason: 'signature_verification_error' };
  }

  return {
    ok: true,
    claims: {
      uid: payload.sub,
      emailVerified: payload.email_verified === true,
      authTime,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
    },
  };
}
