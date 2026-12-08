import { EventEmitter } from 'node:events';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import healthHandler from '../api/health';
import { InMemoryRateLimiter } from '../lib/draftService';
import { calculateAgeing } from '../lib/engine/ageing';
import { analyzePortfolio } from '../lib/engine/index';
import type { BusinessSettings, Invoice } from '../lib/engine/types';
import type { TokenVerifyResult } from '../lib/firebaseTokenVerify';
import {
  checkDualRateLimit,
  getSingleHeader,
  isSameOriginHeaders,
  loadFirebaseProjectId,
  MAX_API_BODY_BYTES,
} from '../lib/httpSecurity';
import { guardAuthenticatedPost, type ServerlessRequest } from '../lib/vercelApi';

interface MockResponseHandle {
  res: ServerResponse;
  headers: Record<string, string>;
  getStatus: () => number;
  getBodyText: () => string;
  getJson: () => Record<string, unknown>;
}

function createMockRes(): MockResponseHandle {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let bodyText = '';

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return res;
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        bodyText += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
      return res;
    },
  } as unknown as ServerResponse;

  return {
    res,
    headers,
    getStatus: () => statusCode,
    getBodyText: () => bodyText,
    getJson: () => JSON.parse(bodyText) as Record<string, unknown>,
  };
}

function createMockReq(options: {
  method?: string;
  headers?: IncomingHttpHeaders;
  body?: unknown;
  remoteAddress?: string;
}): ServerlessRequest & EventEmitter {
  const emitter = new EventEmitter() as ServerlessRequest & EventEmitter;
  emitter.method = options.method ?? 'POST';
  emitter.headers = options.headers ?? {};
  emitter.body = options.body;
  Object.defineProperty(emitter, 'socket', {
    value: { remoteAddress: options.remoteAddress ?? '127.0.0.1' },
    configurable: true,
  });
  return emitter;
}

const VALID_VERIFY = async (): Promise<TokenVerifyResult> => ({
  ok: true,
  claims: {
    uid: 'user-test-123',
    emailVerified: true,
    authTime: Math.floor(Date.now() / 1000) - 10,
    issuedAt: Math.floor(Date.now() / 1000) - 10,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  },
});

const REJECT_VERIFY = async (): Promise<TokenVerifyResult> => ({
  ok: false,
  reason: 'invalid_signature',
});

describe('api/health serverless handler', () => {
  it('returns 200 with minimal status/timestamp payload and private cache headers on GET', () => {
    const req = createMockReq({ method: 'GET' });
    const mock = createMockRes();

    healthHandler(req, mock.res);

    expect(mock.getStatus()).toBe(200);
    const json = mock.getJson();
    expect(json.status).toBe('ok');
    expect(typeof json.timestamp).toBe('string');
    expect(Object.keys(json).sort()).toEqual(['status', 'timestamp']);
    expect(mock.headers['cache-control']).toContain('no-store');
    expect(mock.headers['x-content-type-options']).toBe('nosniff');
    expect(mock.headers['vary']).toBe('Origin');
  });

  it('returns 405 with Allow: GET on non-GET requests', () => {
    const req = createMockReq({ method: 'POST' });
    const mock = createMockRes();

    healthHandler(req, mock.res);

    expect(mock.getStatus()).toBe(405);
    expect(mock.headers['allow']).toBe('GET');
  });
});

describe('lib/httpSecurity shared helpers', () => {
  it('resolves Firebase projectId from env override or firebase-applet-config.json', () => {
    const prev = process.env.FIREBASE_PROJECT_ID;
    try {
      process.env.FIREBASE_PROJECT_ID = 'custom-env-project';
      expect(loadFirebaseProjectId()).toBe('custom-env-project');

      delete process.env.FIREBASE_PROJECT_ID;
      expect(loadFirebaseProjectId()).toBeTruthy();
    } finally {
      if (prev === undefined) {
        delete process.env.FIREBASE_PROJECT_ID;
      } else {
        process.env.FIREBASE_PROJECT_ID = prev;
      }
    }
  });

  it('reads single headers safely for string, array, and missing values', () => {
    expect(getSingleHeader({ 'x-test': 'abc' }, 'X-Test')).toBe('abc');
    expect(getSingleHeader({ 'x-test': ['first', 'second'] }, 'x-test')).toBe('first');
    expect(getSingleHeader({}, 'x-test')).toBe('');
  });

  it('enforces same-origin host checks against Host and X-Forwarded-Host', () => {
    expect(isSameOriginHeaders({ host: 'app.credflow.in' })).toBe(true);
    expect(
      isSameOriginHeaders({
        origin: 'https://app.credflow.in',
        host: 'app.credflow.in',
      }),
    ).toBe(true);
    expect(
      isSameOriginHeaders({
        origin: 'https://app.credflow.in',
        host: 'internal-container:3000',
        'x-forwarded-host': 'app.credflow.in, edge.vercel.net',
      }),
    ).toBe(true);
    expect(
      isSameOriginHeaders({
        origin: 'https://evil.example',
        host: 'app.credflow.in',
      }),
    ).toBe(false);
    expect(isSameOriginHeaders({ origin: 'not-a-valid-url', host: 'app.credflow.in' })).toBe(false);
    expect(isSameOriginHeaders({ origin: 'https://app.credflow.in' })).toBe(false);
  });

  it('enforces dual per-user and per-IP rate limiting independently', () => {
    const limiter = new InMemoryRateLimiter(2, 60_000);
    const now = 1_700_000_000_000;

    expect(checkDualRateLimit(limiter, 'u1', '10.0.0.1', now).allowed).toBe(true);
    expect(checkDualRateLimit(limiter, 'u1', '10.0.0.2', now + 100).allowed).toBe(true);
    // Same user hits limit even from a fresh IP
    const userBlocked = checkDualRateLimit(limiter, 'u1', '10.0.0.3', now + 200);
    expect(userBlocked.allowed).toBe(false);
    expect(userBlocked.retryAfterSec).toBeGreaterThanOrEqual(1);

    // Different users on the same IP hit the IP ceiling
    const ipLimiter = new InMemoryRateLimiter(2, 60_000);
    expect(checkDualRateLimit(ipLimiter, 'u1', '10.0.0.9', now).allowed).toBe(true);
    expect(checkDualRateLimit(ipLimiter, 'u2', '10.0.0.9', now + 100).allowed).toBe(true);
    expect(checkDualRateLimit(ipLimiter, 'u3', '10.0.0.9', now + 200).allowed).toBe(false);
  });
});

describe('guardAuthenticatedPost HTTP integration contract', () => {
  const baseHeaders: IncomingHttpHeaders = {
    host: 'app.credflow.in',
    origin: 'https://app.credflow.in',
    'content-type': 'application/json',
    authorization: 'Bearer fake.jwt.token',
  };

  it('handles OPTIONS preflight: 204 for same-origin and 403 for cross-origin', async () => {
    const okRes = createMockRes();
    const ok = await guardAuthenticatedPost(
      createMockReq({
        method: 'OPTIONS',
        headers: { host: 'app.credflow.in', origin: 'https://app.credflow.in' },
      }),
      okRes.res,
      '/api/draft',
    );
    expect(ok).toBeNull();
    expect(okRes.getStatus()).toBe(204);

    const badRes = createMockRes();
    const bad = await guardAuthenticatedPost(
      createMockReq({
        method: 'OPTIONS',
        headers: { host: 'app.credflow.in', origin: 'https://attacker.test' },
      }),
      badRes.res,
      '/api/draft',
    );
    expect(bad).toBeNull();
    expect(badRes.getStatus()).toBe(403);
  });

  it('rejects non-POST methods with 405 and Allow: POST', async () => {
    const mock = createMockRes();
    const result = await guardAuthenticatedPost(
      createMockReq({ method: 'GET', headers: baseHeaders }),
      mock.res,
      '/api/draft',
    );
    expect(result).toBeNull();
    expect(mock.getStatus()).toBe(405);
    expect(mock.headers['allow']).toBe('POST');
  });

  it('rejects cross-origin POST with 403', async () => {
    const mock = createMockRes();
    const result = await guardAuthenticatedPost(
      createMockReq({
        method: 'POST',
        headers: { ...baseHeaders, origin: 'https://evil.example' },
      }),
      mock.res,
      '/api/draft',
    );
    expect(result).toBeNull();
    expect(mock.getStatus()).toBe(403);
  });

  it('rejects non-JSON Content-Type with 415', async () => {
    const mock = createMockRes();
    const result = await guardAuthenticatedPost(
      createMockReq({
        method: 'POST',
        headers: { ...baseHeaders, 'content-type': 'text/plain' },
      }),
      mock.res,
      '/api/draft',
    );
    expect(result).toBeNull();
    expect(mock.getStatus()).toBe(415);
  });

  it('rejects missing, malformed, and invalid Bearer tokens with 401', async () => {
    for (const authHeader of [undefined, 'Basic abc123', 'Bearer ']) {
      const mock = createMockRes();
      const headers: IncomingHttpHeaders = { ...baseHeaders };
      if (authHeader === undefined) {
        delete headers.authorization;
      } else {
        headers.authorization = authHeader;
      }
      const res = await guardAuthenticatedPost(
        createMockReq({ method: 'POST', headers }),
        mock.res,
        '/api/draft',
        { verifyToken: VALID_VERIFY, projectId: 'test-project' },
      );
      expect(res).toBeNull();
      expect(mock.getStatus()).toBe(401);
    }

    const rejectedMock = createMockRes();
    const rejected = await guardAuthenticatedPost(
      createMockReq({ method: 'POST', headers: baseHeaders }),
      rejectedMock.res,
      '/api/draft',
      { verifyToken: REJECT_VERIFY, projectId: 'test-project' },
    );
    expect(rejected).toBeNull();
    expect(rejectedMock.getStatus()).toBe(401);
  });

  it('accepts valid token with pre-parsed JSON body and respects x-credflow-local-only', async () => {
    const limiter = new InMemoryRateLimiter(5, 60_000);
    const mock = createMockRes();
    const result = await guardAuthenticatedPost(
      createMockReq({
        method: 'POST',
        headers: { ...baseHeaders, 'x-credflow-local-only': '1' },
        body: { invoiceNo: 'INV-1' },
      }),
      mock.res,
      '/api/draft',
      { verifyToken: VALID_VERIFY, projectId: 'test-project', rateLimiter: limiter },
    );
    expect(result).toEqual({
      uid: 'user-test-123',
      body: { invoiceNo: 'INV-1' },
      forceLocal: true,
    });
  });

  it('reads raw Node stream body when req.body is undefined', async () => {
    const limiter = new InMemoryRateLimiter(5, 60_000);
    const mock = createMockRes();
    const req = createMockReq({ method: 'POST', headers: baseHeaders });

    const pending = guardAuthenticatedPost(req, mock.res, '/api/explain', {
      verifyToken: VALID_VERIFY,
      projectId: 'test-project',
      rateLimiter: limiter,
    });

    await Promise.resolve();
    req.emit('data', Buffer.from('{"topic":"score",'));
    req.emit('data', Buffer.from('"value":88}'));
    req.emit('end');

    const result = await pending;
    expect(result).toEqual({
      uid: 'user-test-123',
      body: { topic: 'score', value: 88 },
      forceLocal: false,
    });
  });

  it('returns 413 when pre-parsed or streamed payload exceeds MAX_API_BODY_BYTES', async () => {
    const limiter = new InMemoryRateLimiter(10, 60_000);
    const oversized = { text: 'x'.repeat(MAX_API_BODY_BYTES + 128) };

    const objMock = createMockRes();
    const objRes = await guardAuthenticatedPost(
      createMockReq({ method: 'POST', headers: baseHeaders, body: oversized }),
      objMock.res,
      '/api/draft',
      { verifyToken: VALID_VERIFY, projectId: 'test-project', rateLimiter: limiter },
    );
    expect(objRes).toBeNull();
    expect(objMock.getStatus()).toBe(413);

    const streamMock = createMockRes();
    const streamReq = createMockReq({ method: 'POST', headers: baseHeaders });
    const streamPending = guardAuthenticatedPost(streamReq, streamMock.res, '/api/draft', {
      verifyToken: VALID_VERIFY,
      projectId: 'test-project',
      rateLimiter: limiter,
    });
    await Promise.resolve();
    streamReq.emit('data', Buffer.alloc(MAX_API_BODY_BYTES + 1, 97));
    streamReq.emit('end');

    expect(await streamPending).toBeNull();
    expect(streamMock.getStatus()).toBe(413);
  });

  it('returns 400 for malformed or empty JSON bodies', async () => {
    const limiter = new InMemoryRateLimiter(10, 60_000);

    const strMock = createMockRes();
    const strRes = await guardAuthenticatedPost(
      createMockReq({ method: 'POST', headers: baseHeaders, body: '{bad-json' }),
      strMock.res,
      '/api/draft',
      { verifyToken: VALID_VERIFY, projectId: 'test-project', rateLimiter: limiter },
    );
    expect(strRes).toBeNull();
    expect(strMock.getStatus()).toBe(400);

    const emptyMock = createMockRes();
    const emptyReq = createMockReq({ method: 'POST', headers: baseHeaders });
    const emptyPending = guardAuthenticatedPost(emptyReq, emptyMock.res, '/api/draft', {
      verifyToken: VALID_VERIFY,
      projectId: 'test-project',
      rateLimiter: limiter,
    });
    await Promise.resolve();
    emptyReq.emit('end');

    expect(await emptyPending).toBeNull();
    expect(emptyMock.getStatus()).toBe(400);
  });

  it('returns 429 with Retry-After header when dual rate limit is exceeded', async () => {
    const limiter = new InMemoryRateLimiter(1, 60_000);

    const first = createMockRes();
    const ok = await guardAuthenticatedPost(
      createMockReq({ method: 'POST', headers: baseHeaders, body: { ok: true } }),
      first.res,
      '/api/draft',
      { verifyToken: VALID_VERIFY, projectId: 'test-project', rateLimiter: limiter },
    );
    expect(ok).not.toBeNull();

    const second = createMockRes();
    const blocked = await guardAuthenticatedPost(
      createMockReq({ method: 'POST', headers: baseHeaders, body: { ok: true } }),
      second.res,
      '/api/draft',
      { verifyToken: VALID_VERIFY, projectId: 'test-project', rateLimiter: limiter },
    );
    expect(blocked).toBeNull();
    expect(second.getStatus()).toBe(429);
    expect(Number(second.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });
});

describe('Integer paise accumulation in ageing & portfolio totals', () => {
  const settings: BusinessSettings = {
    businessName: 'Precision Forge',
    udyamRegistered: true,
    enterpriseType: 'micro',
    businessActivity: 'manufacturing',
    bankRate: 6.25,
    buyerTaxRate: 25.168,
    openingCash: 10_000,
    fixedPayments: [],
  };

  it('eliminates IEEE-754 float drift across fractional INR invoices', () => {
    const invoices: Invoice[] = [
      {
        invoiceNo: 'INV-P1',
        buyerName: 'Alpha Works',
        invoiceDate: '2026-10-01',
        acceptanceDate: null,
        amount: 100.1,
        amountPaid: 0,
        agreedCreditDays: 15,
        hasWrittenAgreement: false,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-P2',
        buyerName: 'Alpha Works',
        invoiceDate: '2026-10-01',
        acceptanceDate: null,
        amount: 200.2,
        amountPaid: 0,
        agreedCreditDays: 15,
        hasWrittenAgreement: false,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-P3',
        buyerName: 'Alpha Works',
        invoiceDate: '2026-11-25',
        acceptanceDate: null,
        amount: 0.1,
        amountPaid: 0,
        agreedCreditDays: 15,
        hasWrittenAgreement: false,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-P4',
        buyerName: 'Alpha Works',
        invoiceDate: '2026-11-25',
        acceptanceDate: null,
        amount: 0.2,
        amountPaid: 0,
        agreedCreditDays: 15,
        hasWrittenAgreement: false,
        disputed: false,
        paidDate: null,
      },
    ];

    const ageing = calculateAgeing(invoices, '2026-12-01');
    expect(ageing.totalUnpaid).toBe(300.6);
    expect(ageing.buckets.find((b) => b.key === '0-15')?.amount).toBe(0.3);
    expect(ageing.buckets.find((b) => b.key === '46-90')?.amount).toBe(300.3);

    const analysis = analyzePortfolio(invoices, settings, '2026-12-01');
    expect(analysis.totals.totalPending).toBe(300.6);
    expect(analysis.totals.totalOverdue).toBe(300.3);
    expect(analysis.buyers[0].totalPending).toBe(300.6);
  });
});
