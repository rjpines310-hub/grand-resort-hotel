import { Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from './auth';

const AUDIT_ACTIONS = new Set([
  'CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT',
  'CHECK_IN', 'CHECK_OUT', 'PAYMENT', 'REFUND',
  'RESERVATION_CREATE', 'RESERVATION_UPDATE', 'RESERVATION_CANCEL',
  'QUOTATION_CREATE', 'QUOTATION_UPDATE', 'QUOTATION_ACCEPT',
  'INQUIRY_CREATE', 'INQUIRY_RESPOND',
  'ROOM_ASSIGN', 'ROOM_CHANGE',
  'HOUSEKEEPING_UPDATE', 'MAINTENANCE_CREATE', 'MAINTENANCE_UPDATE',
  'OTA_SYNC', 'SETTINGS_UPDATE',
]);

export const auditMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const startTime = Date.now();
  const originalSend = res.send;

  res.send = function (body?: any): Response {
    const duration = Date.now() - startTime;
    const shouldAudit = shouldAuditRequest(req, res);

    if (shouldAudit && req.user) {
      logAudit(req, res, body, duration).catch(console.error);
    }

    return originalSend.call(this, body);
  };

  next();
};

function shouldAuditRequest(req: Request, res: Response): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return false;
  }

  const path = req.path;
  if (path.includes('/health') || path.includes('/auth/refresh')) {
    return false;
  }

  return res.statusCode >= 200 && res.statusCode < 400;
}

async function logAudit(
  req: AuthenticatedRequest,
  res: Response,
  body: any,
  duration: number
) {
  try {
    const action = determineAction(req.method, req.path);
    const resource = determineResource(req.path);
    const resourceId = extractResourceId(req.path, body);

    await prisma.auditLog.create({
      data: {
        userId: req.user?.id,
        action,
        resource,
        resourceId,
        oldData: (req.oldData as any) ?? undefined,
        newData: redact(safeParseJson(body)),
        ipAddress: req.ip || req.headers['x-forwarded-for'] as string,
        userAgent: req.headers['user-agent'],
      },
    });
  } catch (error) {
    console.error('Audit log error:', error);
  }
}

function determineAction(method: string, path: string): string {
  const actionMap: Record<string, string> = {
    POST: 'CREATE',
    PUT: 'UPDATE',
    PATCH: 'UPDATE',
    DELETE: 'DELETE',
  };

  const baseAction = actionMap[method] || method;

  if (path.includes('/check-in')) return 'CHECK_IN';
  if (path.includes('/check-out')) return 'CHECK_OUT';
  if (path.includes('/payment')) return 'PAYMENT';
  if (path.includes('/refund')) return 'REFUND';
  if (path.includes('/reservations') && method === 'POST') return 'RESERVATION_CREATE';
  if (path.includes('/quotations') && method === 'POST') return 'QUOTATION_CREATE';
  if (path.includes('/inquiries') && method === 'POST') return 'INQUIRY_CREATE';

  return baseAction;
}

function determineResource(path: string): string {
  const segments = path.split('/').filter(Boolean);
  const apiIndex = segments.findIndex(s => s === 'api' || s === 'v1');
  const resource = segments[apiIndex + 1] || 'unknown';
  return resource.toUpperCase();
}

function extractResourceId(path: string, body: any): string | undefined {
  const segments = path.split('/').filter(Boolean);
  const lastSegment = segments[segments.length - 1];
  if (lastSegment && (!isNaN(Number(lastSegment)) || lastSegment.includes('-'))) {
    return lastSegment;
  }
  return body?.id || body?.reference;
}

const SENSITIVE_KEYS = /password|token|secret|credentials|passwordHash/i;

/** Strips secrets and caps size so audit rows never hold credentials or huge payloads. */
function redact(data: any): any {
  if (data == null) return undefined;
  const json = JSON.stringify(data, (k, v) => (SENSITIVE_KEYS.test(k) ? '[redacted]' : v));
  if (!json) return undefined;
  return json.length > 20_000 ? { truncated: true, size: json.length } : JSON.parse(json);
}

function safeParseJson(data: any): any {
  try {
    return typeof data === 'string' ? JSON.parse(data) : data;
  } catch {
    return data;
  }
}