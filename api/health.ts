import type { ServerResponse } from 'node:http';
import { sendJson, type ServerlessRequest } from '../lib/vercelApi';

export default function handler(req: ServerlessRequest, res: ServerResponse): void {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }
  sendJson(res, 200, {
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
}
