import { createHash } from 'node:crypto';

export type SecurityAuditAction =
  | 'api_auth_rejected'
  | 'api_origin_rejected'
  | 'api_content_type_rejected'
  | 'api_rate_limited'
  | 'api_payload_too_large'
  | 'api_malformed_json'
  | 'ai_draft_requested'
  | 'ai_explain_requested'
  | 'server_unhandled_error';

export type SecurityAuditOutcome = 'allowed' | 'blocked' | 'error';

export interface SecurityAuditEvent {
  timestamp: string;
  action: SecurityAuditAction;
  outcome: SecurityAuditOutcome;
  route: string;
  method: string;
  actorHash: string;
  statusCode: number;
  reason?: string;
}

const MAX_BUFFER_EVENTS = 500;

/**
 * Produces a short, irreversible SHA-256 prefix for caller correlation so raw
 * IP addresses, UIDs, emails, tokens, and financial figures are never logged.
 */
export function hashAuditActor(rawIdentifier: string): string {
  const input = (rawIdentifier || 'anonymous').trim();
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

/**
 * In-memory append-only ring buffer for structured server-side security events.
 * Emits sanitized JSON lines on blocked/error events without PII or secrets.
 */
export class SecurityAuditLogger {
  private readonly events: SecurityAuditEvent[] = [];

  record(input: {
    action: SecurityAuditAction;
    outcome: SecurityAuditOutcome;
    route: string;
    method: string;
    actorId: string;
    statusCode: number;
    reason?: string;
    emitConsole?: boolean;
  }): SecurityAuditEvent {
    const event: SecurityAuditEvent = {
      timestamp: new Date().toISOString(),
      action: input.action,
      outcome: input.outcome,
      route: input.route.slice(0, 120),
      method: input.method.slice(0, 16),
      actorHash: hashAuditActor(input.actorId),
      statusCode: input.statusCode,
      ...(input.reason ? { reason: input.reason.slice(0, 80) } : {}),
    };

    if (this.events.length >= MAX_BUFFER_EVENTS) {
      this.events.shift();
    }
    this.events.push(event);

    if (input.emitConsole !== false && input.outcome !== 'allowed') {
      console.warn('[security-audit]', JSON.stringify(event));
    }

    return event;
  }

  getRecent(limit = 50): readonly SecurityAuditEvent[] {
    const count = Math.max(1, Math.min(limit, MAX_BUFFER_EVENTS));
    return this.events.slice(-count);
  }

  clear(): void {
    this.events.length = 0;
  }
}

export const securityAudit = new SecurityAuditLogger();
