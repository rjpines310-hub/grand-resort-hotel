import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest, loadRolePermissions } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { DEFAULT_ROLE_PERMISSIONS } from '../config/permissions';

const ROLES = Object.values(UserRole);

const publicUser = {
  id: true, email: true, firstName: true, lastName: true, phone: true, avatar: true, role: true,
  isActive: true, emailVerified: true, lastLoginAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.UserSelect;

/** Only a super admin may grant or revoke the super admin role. */
function assertCanAssignRole(actor: AuthenticatedRequest['user'], targetRole: string, currentRole?: string) {
  const touchesSuperAdmin = targetRole === 'SUPER_ADMIN' || currentRole === 'SUPER_ADMIN';
  if (touchesSuperAdmin && actor?.role !== 'SUPER_ADMIN') {
    throw new AppError('Only a super admin can grant or change the super admin role', 403);
  }
}

async function assertNotLastSuperAdmin(userId: string) {
  const others = await prisma.user.count({ where: { role: 'SUPER_ADMIN', isActive: true, id: { not: userId } } });
  if (others === 0) throw new AppError('At least one active super admin is required', 400);
}

export const userController = {
  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, role, isActive, search } = req.query;

    const where: Prisma.UserWhereInput = {};
    if (role) where.role = role as UserRole;
    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (search) {
      const s = String(search);
      where.OR = [
        { email: { contains: s, mode: 'insensitive' } },
        { firstName: { contains: s, mode: 'insensitive' } },
        { lastName: { contains: s, mode: 'insensitive' } },
      ];
    }

    const [users, total, byRole] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          ...publicUser,
          _count: { select: { assignedInquiries: true, assignedReservations: true, housekeepingTasks: true, maintenanceTasks: true } },
        },
        orderBy: [{ isActive: 'desc' }, { firstName: 'asc' }],
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.user.count({ where }),
      prisma.user.groupBy({ by: ['role'], where: { isActive: true }, _count: true }),
    ]);

    res.json({
      users,
      byRole: Object.fromEntries(byRole.map(r => [r.role, r._count])),
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.max(1, Math.ceil(total / Number(limit))) },
    });
  },

  async getRoles(_req: AuthenticatedRequest, res: Response) {
    res.json({ roles: ROLES });
  },

  /** Effective permission matrix per role. */
  async getPermissions(_req: AuthenticatedRequest, res: Response) {
    const rows = await prisma.rolePermission.findMany({ orderBy: [{ role: 'asc' }, { resource: 'asc' }, { action: 'asc' }] });
    const matrix: Record<string, string[]> = Object.fromEntries(ROLES.map(r => [r, [] as string[]]));
    for (const p of rows) matrix[p.role].push(`${p.resource}:${p.action}`);
    res.json({ permissions: rows, matrix, defaults: DEFAULT_ROLE_PERMISSIONS });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: publicUser });
    if (!user) throw new AppError('User not found', 404);
    res.json({ user: { ...user, permissions: await loadRolePermissions(user.role) } });
  },

  async create(req: AuthenticatedRequest, res: Response) {
    const { email, password, firstName, lastName, phone, role } = req.body;
    assertCanAssignRole(req.user, role);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new AppError('A staff account with this email already exists', 409);

    const user = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 12), firstName, lastName, phone: phone || null, role, emailVerified: true },
      select: publicUser,
    });
    res.status(201).json({ user });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { firstName, lastName, phone, role, isActive } = req.body;

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppError('User not found', 404);

    if (role && role !== user.role) {
      assertCanAssignRole(req.user, role, user.role);
      if (id === req.user!.id) throw new AppError('You cannot change your own role', 400);
      if (user.role === 'SUPER_ADMIN') await assertNotLastSuperAdmin(id);
    }
    if (isActive === false) {
      if (id === req.user!.id) throw new AppError('You cannot deactivate your own account', 400);
      if (user.role === 'SUPER_ADMIN') {
        assertCanAssignRole(req.user, user.role, user.role);
        await assertNotLastSuperAdmin(id);
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        phone: phone === undefined ? undefined : phone || null,
        role: role || undefined,
        isActive,
      },
      select: publicUser,
    });
    res.json({ user: updated });
  },

  async resetPassword(req: AuthenticatedRequest, res: Response) {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw new AppError('User not found', 404);
    assertCanAssignRole(req.user, user.role, user.role);

    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(req.body.password, 12) } });
    res.json({ message: `Password updated for ${user.firstName} ${user.lastName}` });
  },

  /** Replaces the permission set of a role (super admin only via route guard). */
  async updateRolePermissions(req: AuthenticatedRequest, res: Response) {
    const role = req.params.role as UserRole;
    const { permissions } = req.body as { permissions: Array<{ resource: string; action: string }> };
    if (!ROLES.includes(role)) throw new AppError('Unknown role', 400);
    if (role === 'SUPER_ADMIN') throw new AppError('Super admin always has full access', 400);

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { role } }),
      prisma.rolePermission.createMany({
        data: permissions.map(p => ({ role, resource: p.resource, action: p.action as any })),
        skipDuplicates: true,
      }),
    ]);
    res.json({ role, permissions: await loadRolePermissions(role) });
  },

  /** Legacy alias: update the permissions of the given user's role. */
  async updatePermissions(req: AuthenticatedRequest, res: Response) {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw new AppError('User not found', 404);
    req.params.role = user.role;
    return userController.updateRolePermissions(req, res);
  },

  /**
   * Staff with operational history (notes, tasks, audit trail) are deactivated
   * rather than deleted so records stay attributable.
   */
  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    if (id === req.user!.id) throw new AppError('You cannot delete your own account', 400);

    const user = await prisma.user.findUnique({
      where: { id },
      include: { _count: { select: { guestNotes: true, internalNotes: true, reportedMaintenanceTasks: true, foundItems: true, auditLogs: true, createdReservations: true } } },
    });
    if (!user) throw new AppError('User not found', 404);
    assertCanAssignRole(req.user, user.role, user.role);
    if (user.role === 'SUPER_ADMIN') await assertNotLastSuperAdmin(id);

    const hasHistory = Object.values(user._count).some(n => n > 0);
    if (hasHistory) {
      await prisma.user.update({ where: { id }, data: { isActive: false } });
      return res.json({ message: `${user.firstName} has activity on record, so the account was deactivated instead of deleted`, deactivated: true });
    }

    await prisma.user.delete({ where: { id } });
    res.json({ message: 'User deleted' });
  },
};
