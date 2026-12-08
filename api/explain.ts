import type { ServerResponse } from 'node:http';
import { processExplainRequest } from '../lib/explainService';
import { securityAudit } from '../lib/securityAudit';
import { guardAuthenticatedPost, sendJson, type ServerlessRequest } from '../lib/vercelApi';

export default async function handler(req: ServerlessRequest, res: ServerResponse): Promise<void> {
  try {
    const ctx = await guardAuthenticatedPost(req, res, '/api/explain');
    if (!ctx) return;

    const result = await processExplainRequest(ctx.body, {
      apiKey: ctx.forceLocal ? '' : process.env.GEMINI_API_KEY,
      clientScope: `uid:${ctx.uid}`,
    });

    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return;
    }

    securityAudit.record({
      action: 'ai_explain_requested',
      outcome: 'allowed',
      route: '/api/explain',
      method: 'POST',
      actorId: ctx.uid,
      statusCode: 200,
      reason: result.payload.source,
      emitConsole: false,
    });

    sendJson(res, 200, result.payload);
  } catch {
    securityAudit.record({
      action: 'server_unhandled_error',
      outcome: 'error',
      route: '/api/explain',
      method: req.method || 'POST',
      actorId: 'vercel',
      statusCode: 500,
    });
    sendJson(res, 500, { error: 'An unexpected error occurred. Please try again.' });
  }
}
