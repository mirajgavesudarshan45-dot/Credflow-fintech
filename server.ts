import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultRateLimiter, processDraftRequest } from './lib/draftService.ts';
import { processExplainRequest } from './lib/explainService.ts';
import { extractBearerToken, verifyFirebaseIdToken } from './lib/firebaseTokenVerify.ts';
import {
  checkDualRateLimit,
  isSameOriginHeaders,
  loadFirebaseProjectId,
  PRODUCTION_CSP_HEADER,
} from './lib/httpSecurity.ts';
import { securityAudit } from './lib/securityAudit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const FIREBASE_PROJECT_ID = loadFirebaseProjectId([__dirname]);

/**
 * Extracts normalized client IP using Express's `trust proxy = 1` resolution
 * so spoofed leftmost `X-Forwarded-For` headers cannot bypass rate limiting.
 */
function getTrustedClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Cryptographically verifies the caller's Firebase Auth ID token (RS256)
 * against Google's official X.509 certificates for this project.
 */
async function authenticateApiCaller(
  req: express.Request,
): Promise<
  | { ok: true; uid: string; ip: string; emailVerified: boolean }
  | { ok: false; reason: string; ip: string }
> {
  const ip = getTrustedClientIp(req);
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    return {
      ok: false,
      reason: req.headers.authorization === undefined ? 'missing_token' : 'malformed_header',
      ip,
    };
  }
  const verified = await verifyFirebaseIdToken(token, FIREBASE_PROJECT_ID);
  if (!verified.ok) {
    return { ok: false, reason: verified.reason, ip };
  }
  return {
    ok: true,
    uid: verified.claims.uid,
    ip,
    emailVerified: verified.claims.emailVerified,
  };
}

/**
 * Verifies that state-changing / AI API requests come from the same host
 * (blocks cross-origin abuse from third-party websites while supporting
 * reverse proxies via X-Forwarded-Host).
 */
export function isSameOriginRequest(req: Pick<express.Request, 'headers'>): boolean {
  return isSameOriginHeaders(req.headers);
}

async function startServer(): Promise<void> {
  const app = express();

  app.disable('x-powered-by');
  // Trust the single immediate reverse proxy hop (e.g. Cloud Run) so req.ip cannot be spoofed
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '24kb', strict: true }));

  // Baseline security headers (avoid X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader('Content-Security-Policy', PRODUCTION_CSP_HEADER);
    }
    next();
  });

  // Strict privacy, origin & content-type checks for all API endpoints (never cache financial data)
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      if (!isSameOriginRequest(req)) {
        securityAudit.record({
          action: 'api_origin_rejected',
          outcome: 'blocked',
          route: req.path,
          method: req.method,
          actorId: getTrustedClientIp(req),
          statusCode: 403,
          reason: 'cross_origin_preflight',
        });
        res.status(403).json({ error: 'Cross-origin requests are not permitted.' });
        return;
      }
      res.status(204).end();
      return;
    }

    if (
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    ) {
      if (!isSameOriginRequest(req)) {
        securityAudit.record({
          action: 'api_origin_rejected',
          outcome: 'blocked',
          route: req.path,
          method: req.method,
          actorId: getTrustedClientIp(req),
          statusCode: 403,
          reason: 'origin_mismatch',
        });
        res.status(403).json({ error: 'Cross-origin requests are not permitted.' });
        return;
      }
      const contentType = req.headers['content-type'] ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        securityAudit.record({
          action: 'api_content_type_rejected',
          outcome: 'blocked',
          route: req.path,
          method: req.method,
          actorId: getTrustedClientIp(req),
          statusCode: 415,
          reason: 'unsupported_media_type',
        });
        res.status(415).json({ error: 'Content-Type must be application/json.' });
        return;
      }
    }

    next();
  });

  // GET /api/health — minimal liveness check (never exposes secret status or internal topology)
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  // POST /api/draft — authenticated AI payment reminder drafting with PII redaction & template fallback
  app.post('/api/draft', async (req, res, next) => {
    try {
      const caller = await authenticateApiCaller(req);
      if (!caller.ok) {
        securityAudit.record({
          action: 'api_auth_rejected',
          outcome: 'blocked',
          route: '/api/draft',
          method: 'POST',
          actorId: caller.ip,
          statusCode: 401,
          reason: caller.reason,
        });
        res.status(401).json({ error: 'Authentication required. Please sign in and try again.' });
        return;
      }

      const rate = checkDualRateLimit(defaultRateLimiter, caller.uid, caller.ip);
      if (!rate.allowed) {
        securityAudit.record({
          action: 'api_rate_limited',
          outcome: 'blocked',
          route: '/api/draft',
          method: 'POST',
          actorId: caller.uid,
          statusCode: 429,
        });
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        res.status(429).json({
          error: `Too many draft requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
        });
        return;
      }

      const forceLocal = req.headers['x-credflow-local-only'] === '1';
      const result = await processDraftRequest(req.body, {
        apiKey: forceLocal ? '' : process.env.GEMINI_API_KEY,
        // Strictly isolate cache entries per verified Firebase UID (never shared across businesses)
        clientScope: `uid:${caller.uid}`,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      securityAudit.record({
        action: 'ai_draft_requested',
        outcome: 'allowed',
        route: '/api/draft',
        method: 'POST',
        actorId: caller.uid,
        statusCode: 200,
        reason: result.payload.source,
        emitConsole: false,
      });

      res.status(200).json(result.payload);
    } catch (err) {
      next(err);
    }
  });

  app.all('/api/draft', (_req, res) => {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
  });

  // POST /api/explain — authenticated plain-language explanations with PII redaction & local fallback
  app.post('/api/explain', async (req, res, next) => {
    try {
      const caller = await authenticateApiCaller(req);
      if (!caller.ok) {
        securityAudit.record({
          action: 'api_auth_rejected',
          outcome: 'blocked',
          route: '/api/explain',
          method: 'POST',
          actorId: caller.ip,
          statusCode: 401,
          reason: caller.reason,
        });
        res.status(401).json({ error: 'Authentication required. Please sign in and try again.' });
        return;
      }

      const rate = checkDualRateLimit(defaultRateLimiter, caller.uid, caller.ip);
      if (!rate.allowed) {
        securityAudit.record({
          action: 'api_rate_limited',
          outcome: 'blocked',
          route: '/api/explain',
          method: 'POST',
          actorId: caller.uid,
          statusCode: 429,
        });
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        res.status(429).json({
          error: `Too many requests. Please wait ${rate.retryAfterSec} seconds and try again.`,
        });
        return;
      }

      const forceLocal = req.headers['x-credflow-local-only'] === '1';
      const result = await processExplainRequest(req.body, {
        apiKey: forceLocal ? '' : process.env.GEMINI_API_KEY,
        // Strictly isolate cache entries per verified Firebase UID (never shared across businesses)
        clientScope: `uid:${caller.uid}`,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      securityAudit.record({
        action: 'ai_explain_requested',
        outcome: 'allowed',
        route: '/api/explain',
        method: 'POST',
        actorId: caller.uid,
        statusCode: 200,
        reason: result.payload.source,
        emitConsole: false,
      });

      res.status(200).json(result.payload);
    } catch (err) {
      next(err);
    }
  });

  app.all('/api/explain', (_req, res) => {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
  });

  // Reject unknown API routes cleanly as JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Mount Vite dev middleware in development or serve built static files in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  // Graceful JSON parse & generic 500 error handler (never expose internal stack traces)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof SyntaxError && 'status' in err) {
        securityAudit.record({
          action: 'api_malformed_json',
          outcome: 'blocked',
          route: req.path,
          method: req.method,
          actorId: getTrustedClientIp(req),
          statusCode: 400,
        });
        res.status(400).json({ error: 'Malformed JSON body.' });
        return;
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        securityAudit.record({
          action: 'api_payload_too_large',
          outcome: 'blocked',
          route: req.path,
          method: req.method,
          actorId: getTrustedClientIp(req),
          statusCode: 413,
        });
        res.status(413).json({ error: 'Request body exceeds maximum allowed size (24 KB).' });
        return;
      }
      securityAudit.record({
        action: 'server_unhandled_error',
        outcome: 'error',
        route: req.path,
        method: req.method,
        actorId: getTrustedClientIp(req),
        statusCode: 500,
      });
      res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
    },
  );

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CredFlow server listening on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down CredFlow server gracefully...`);
    const forceTimer = setTimeout(() => process.exit(1), 10_000);
    forceTimer.unref();
    httpServer.close(() => {
      clearTimeout(forceTimer);
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start CredFlow server:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
