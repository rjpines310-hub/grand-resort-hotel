import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { prisma } from '../utils/prisma';
import { hasPermission } from '../config/permissions';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    avatar?: string | null;
    role: string;
    permissions: string[];
  };
  oldData?: unknown;
}

/** Permissions are granted per role (see `role_permissions`). */
export async function loadRolePermissions(role: string): Promise<string[]> {
  const rows = await prisma.rolePermission.findMany({ where: { role: role as any } });
  return rows.map(p => `${p.resource}:${p.action}`);
}

async function resolveUser(token: string) {
  const decoded = jwt.verify(token, config.jwt.secret) as { userId: string; type?: string };
  if (decoded.type && decoded.type !== 'access') return null;

  const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
  if (!user || !user.isActive) return null;

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    avatar: user.avatar,
    role: user.role,
    permissions: await loadRolePermissions(user.role),
  };
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return req.cookies?.accessToken;
}

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await resolveUser(token);
    if (!user) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: 'Token expired' });
    }
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    next(error);
  }
};

export const optionalAuth = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const token = extractToken(req);
    if (token) {
      const user = await resolveUser(token);
      if (user) req.user = user;
    }
  } catch {
    // Invalid/expired token on a public route: continue anonymously.
  }
  next();
};

export const requirePermission = (resource: string, action: string) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (req.user.role !== 'SUPER_ADMIN' && !hasPermission(req.user.permissions, resource, action)) {
      return res.status(403).json({ error: `You don't have permission to ${action.toLowerCase()} ${resource}` });
    }

    next();
  };
};

export const requireRole = (...roles: string[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient role' });
    }

    next();
  };
};
