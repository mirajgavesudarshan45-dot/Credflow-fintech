import { createSign, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_CSV_COLUMNS, parseAndValidateCsv, validateCsvFileMeta } from '../lib/csv';
import { DraftCache } from '../lib/draftService';
import { extractBearerToken, verifyFirebaseIdToken } from '../lib/firebaseTokenVerify';
import { hashAuditActor, SecurityAuditLogger } from '../lib/securityAudit';

const ROOT = path.resolve(import.meta.dirname, '..');
const PROJECT_ID = 'data-solstice-b3kqt';
const NOW_SEC = 1_800_000_000;

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function signTestJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  keyPem = privateKey,
): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(keyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

const mockGetCerts = async () => ({ 'test-kid-1': publicKey });

describe('Cryptographic Firebase ID Token Verification (RS256)', () => {
  it('extracts valid Bearer JWT headers and rejects malformed or oversized values', () => {
    expect(extractBearerToken('Bearer aaa.bbb.ccc')).toBe('aaa.bbb.ccc');
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer only.two')).toBeNull();
    expect(extractBearerToken(`Bearer ${'a'.repeat(4200)}.b.c`)).toBeNull();
  });

  it('accepts a validly signed RS256 Firebase ID token and returns verified claims', async () => {
    const token = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1', typ: 'JWT' },
      {
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        aud: PROJECT_ID,
        sub: 'user_business_A_123',
        iat: NOW_SEC - 60,
        auth_time: NOW_SEC - 60,
        exp: NOW_SEC + 3600,
        email_verified: true,
      },
    );
    const res = await verifyFirebaseIdToken(token, PROJECT_ID, {
      getCerts: mockGetCerts,
      nowSec: NOW_SEC,
    });
    expect(res).toEqual({
      ok: true,
      claims: {
        uid: 'user_business_A_123',
        emailVerified: true,
        authTime: NOW_SEC - 60,
        issuedAt: NOW_SEC - 60,
        expiresAt: NOW_SEC + 3600,
      },
    });
  });

  it('rejects expired, wrong-audience, wrong-issuer, alg=none, tampered, and unknown-kid tokens', async () => {
    const basePayload = {
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      aud: PROJECT_ID,
      sub: 'user_business_A_123',
      iat: NOW_SEC - 60,
      exp: NOW_SEC + 3600,
      email_verified: true,
    };

    const expired = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      { ...basePayload, exp: NOW_SEC - 1 },
    );
    expect(
      await verifyFirebaseIdToken(expired, PROJECT_ID, { getCerts: mockGetCerts, nowSec: NOW_SEC }),
    ).toEqual({ ok: false, reason: 'token_expired' });

    const wrongAud = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      { ...basePayload, aud: 'other-firebase-project' },
    );
    expect(
      await verifyFirebaseIdToken(wrongAud, PROJECT_ID, { getCerts: mockGetCerts, nowSec: NOW_SEC }),
    ).toEqual({ ok: false, reason: 'invalid_audience' });

    const wrongIss = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      { ...basePayload, iss: 'https://evil.example.com' },
    );
    expect(
      await verifyFirebaseIdToken(wrongIss, PROJECT_ID, { getCerts: mockGetCerts, nowSec: NOW_SEC }),
    ).toEqual({ ok: false, reason: 'invalid_issuer' });

    const algNone = signTestJwt({ alg: 'none', kid: 'test-kid-1' }, basePayload);
    expect(
      await verifyFirebaseIdToken(algNone, PROJECT_ID, { getCerts: mockGetCerts, nowSec: NOW_SEC }),
    ).toEqual({ ok: false, reason: 'invalid_jwt_header' });

    const futureIat = signTestJwt(
      { alg: 'RS256', kid: 'test-kid-1' },
      { ...basePayload, iat: NOW_SEC + 999 },
    );
    expect(
      await verifyFirebaseIdToken(futureIat, PROJECT_ID, { getCerts: mockGetCerts, nowSec: NOW_SEC }),
    ).toEqual({ ok: false, reason: 'invalid_issued_at' });

    const valid = signTestJwt({ alg: 'RS256', kid: 'test-kid-1' }, basePayload);
    const [h, , s] = valid.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...basePayload, sub: 'victim_business_B' }),
    ).toString('base64url');
    expect(
      await verifyFirebaseIdToken(`${h}.${forgedPayload}.${s}`, PROJECT_ID, {
        getCerts: mockGetCerts,
        nowSec: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'invalid_signature' });

    let refreshCount = 0;
    const unknownKid = signTestJwt({ alg: 'RS256', kid: 'rotated-kid-99' }, basePayload);
    expect(
      await verifyFirebaseIdToken(unknownKid, PROJECT_ID, {
        getCerts: async (force) => {
          if (force) refreshCount += 1;
          return { 'test-kid-1': publicKey };
        },
        nowSec: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'unknown_signing_key' });
    expect(refreshCount).toBe(1);
  });
});

describe('Cross-Business AI Cache Isolation', () => {
  it('generates distinct SHA-256 cache keys for Business A and Business B with identical invoice facts', () => {
    const cache = new DraftCache();
    const facts = {
      buyerName: 'Shared Supplier Pvt Ltd',
      invoiceNos: ['INV-2026-01'],
      outstanding: 100000,
      daysLate: 20,
      dueDate: '2026-11-15',
      interest: 1200,
      taxAtRisk: 0,
      interestRight: true,
      taxLever: false,
    };
    const keyA = cache.makeKey(facts.invoiceNos, 2, 'en', 'email', facts, 'uid:business_A');
    const keyB = cache.makeKey(facts.invoiceNos, 2, 'en', 'email', facts, 'uid:business_B');
    expect(keyA).not.toBe(keyB);
    expect(keyA).not.toContain('business_A');
    expect(keyA).not.toContain('Shared Supplier');
  });
});

describe('Privacy-Safe Security Audit Logger', () => {
  it('hashes actor identifiers irreversibly and bounds ring-buffer size', () => {
    const logger = new SecurityAuditLogger();
    const rawEmail = 'owner@msme-example.in';
    const event = logger.record({
      action: 'api_auth_rejected',
      outcome: 'blocked',
      route: '/api/draft',
      method: 'POST',
      actorId: rawEmail,
      statusCode: 401,
      reason: 'missing_token',
      emitConsole: false,
    });
    expect(event.actorHash).toBe(hashAuditActor(rawEmail));
    expect(event.actorHash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(event)).not.toContain(rawEmail);

    for (let i = 0; i < 550; i += 1) {
      logger.record({
        action: 'ai_draft_requested',
        outcome: 'allowed',
        route: '/api/draft',
        method: 'POST',
        actorId: `uid-${i}`,
        statusCode: 200,
        emitConsole: false,
      });
    }
    expect(logger.getRecent(1000).length).toBeLessThanOrEqual(500);
  });
});

describe('CSV Upload & Formula-Injection Security Hardening', () => {
  it('rejects path traversal, slashes, null bytes, and disallowed file types in metadata', () => {
    expect(validateCsvFileMeta({ name: '../../etc/passwd.csv', size: 128, type: 'text/csv' })).not.toBeNull();
    expect(validateCsvFileMeta({ name: 'folder\\ledger.csv', size: 128, type: 'text/csv' })).not.toBeNull();
    expect(validateCsvFileMeta({ name: 'bad\u0000name.csv', size: 128, type: 'text/csv' })).not.toBeNull();
    expect(validateCsvFileMeta({ name: 'payload.svg', size: 128, type: 'image/svg+xml' })).not.toBeNull();
    expect(validateCsvFileMeta({ name: 'payload.html', size: 128, type: 'text/html' })).not.toBeNull();
    expect(validateCsvFileMeta({ name: 'invoices-dec-2026.csv', size: 512, type: 'text/csv' })).toBeNull();
  });

  it('rejects binary null-byte content and excessively wide column headers', () => {
    const binaryResult = parseAndValidateCsv('invoice_no,buyer_name\u0000,invoice_date,amount\n1,A,2026-11-01,100', '2026-12-07');
    expect(binaryResult.fatalError).toContain('binary');

    const manyHeaders = [
      'invoice_no',
      'buyer_name',
      'invoice_date',
      'amount',
      ...Array.from({ length: MAX_CSV_COLUMNS }, (_, i) => `extra_${i}`),
    ];
    const wideResult = parseAndValidateCsv(
      `${manyHeaders.join(',')}\nINV-1,Acme,2026-11-01,1000`,
      '2026-12-07',
    );
    expect(wideResult.fatalError).toContain(`${MAX_CSV_COLUMNS}-column limit`);
  });

  it('neutralizes leading spreadsheet formula prefixes on imported invoice_no and buyer_name', () => {
    const csv = [
      'invoice_no,buyer_name,invoice_date,amount',
      '=INV-9001,@SUM Acme Exports,2026-11-10,25000',
    ].join('\n');
    const result = parseAndValidateCsv(csv, '2026-12-07');
    expect(result.validInvoices).toHaveLength(1);
    expect(result.validInvoices[0].invoiceNo).toBe('INV-9001');
    expect(result.validInvoices[0].buyerName.startsWith('@')).toBe(false);
    expect(result.validInvoices[0].buyerName).toContain('Acme Exports');
  });
});

describe('Server & Frontend API Security Contracts', () => {
  it('verifies server.ts enforces RS256 token verification, minimal /api/health, and token caps', () => {
    const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
    expect(serverSrc).toContain('verifyFirebaseIdToken');
    expect(serverSrc).not.toContain('aiDraftingMode');
    expect(serverSrc).toContain('res.status(401)');
    expect(serverSrc).toContain('res.status(405)');
    expect(serverSrc).toContain('clientScope: `uid:${caller.uid}`');
    expect(serverSrc).toContain('PRODUCTION_CSP_HEADER');

    const httpSecuritySrc = fs.readFileSync(path.join(ROOT, 'lib', 'httpSecurity.ts'), 'utf8');
    expect(httpSecuritySrc).toContain('upgrade-insecure-requests');

    const draftSrc = fs.readFileSync(path.join(ROOT, 'lib', 'draftService.ts'), 'utf8');
    expect(draftSrc).toContain('maxOutputTokens: 320');
  });

  it('verifies all frontend /api/ callers route through authedPostJson', () => {
    const callers = [
      'src/components/ReminderDrawer.tsx',
      'src/pages/TodayPage.tsx',
      'src/pages/BuyersPage.tsx',
      'src/pages/AiAssistantPage.tsx',
    ];
    for (const rel of callers) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content).toContain('authedPostJson');
      expect(content).not.toMatch(/fetch\(\s*['"]\/api\//);
    }
  });
});
