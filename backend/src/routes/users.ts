import { Router, Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { body, query, param } from 'express-validator';
import { userController } from '../controllers/userController';
import { authMiddleware, requirePermission, requireRole } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

// Names only: lets supervisors assign work without access to the user directory.
router.get('/staff',
  authMiddleware,
  [query('role').optional().isIn(['HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'RECEPTIONIST', 'RESERVATION_OFFICER'])],
  validateRequest,
  async (req: Request, res: Response) => {
    const staff = await prisma.user.findMany({
      where: { isActive: true, ...(req.query.role ? { role: req.query.role as UserRole } : {}) },
      select: { id: true, firstName: true, lastName: true, role: true },
      orderBy: { firstName: 'asc' },
    });
    res.json({ staff });
  }
);

router.get('/',
  authMiddleware,
  requirePermission('users', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('role').optional().isIn(['SUPER_ADMIN', 'GENERAL_MANAGER', 'RESERVATION_OFFICER', 'RECEPTIONIST', 'HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'ACCOUNTANT', 'MARKETING_STAFF']),
    query('isActive').optional().isBoolean(),
    query('search').optional().trim(),
  ],
  validateRequest,
  userController.list
);

router.get('/roles',
  authMiddleware,
  requirePermission('users', 'VIEW'),
  userController.getRoles
);

router.get('/permissions',
  authMiddleware,
  requirePermission('users', 'VIEW'),
  userController.getPermissions
);

router.get('/:id',
  authMiddleware,
  requirePermission('users', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  userController.getById
);

router.post('/',
  authMiddleware,
  requirePermission('users', 'CREATE'),
  [
    body('email').isEmail().withMessage('Enter a valid email').normalizeEmail({ gmail_remove_dots: false }),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    body('firstName').trim().notEmpty(),
    body('lastName').trim().notEmpty(),
    body('phone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('role').isIn(['SUPER_ADMIN', 'GENERAL_MANAGER', 'RESERVATION_OFFICER', 'RECEPTIONIST', 'HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'ACCOUNTANT', 'MARKETING_STAFF']),
    body('propertyIds').optional().isArray(),
  ],
  validateRequest,
  userController.create
);

router.put('/:id',
  authMiddleware,
  requirePermission('users', 'EDIT'),
  [
    param('id').isUUID(),
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional().trim().notEmpty(),
    body('phone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('role').optional().isIn(['SUPER_ADMIN', 'GENERAL_MANAGER', 'RESERVATION_OFFICER', 'RECEPTIONIST', 'HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'ACCOUNTANT', 'MARKETING_STAFF']),
    body('isActive').optional().isBoolean(),
    body('propertyIds').optional().isArray(),
  ],
  validateRequest,
  userController.update
);

router.put('/:id/password',
  authMiddleware,
  requirePermission('users', 'EDIT'),
  [
    param('id').isUUID(),
    body('password').isLength({ min: 8 }),
  ],
  validateRequest,
  userController.resetPassword
);

router.put('/roles/:role/permissions',
  authMiddleware,
  requireRole('SUPER_ADMIN'),
  [
    param('role').isIn(['GENERAL_MANAGER', 'RESERVATION_OFFICER', 'RECEPTIONIST', 'HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'ACCOUNTANT', 'MARKETING_STAFF']),
    body('permissions').isArray(),
    body('permissions.*.resource').trim().notEmpty(),
    body('permissions.*.action').isIn(['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'MANAGE']),
  ],
  validateRequest,
  userController.updateRolePermissions
);

router.put('/:id/permissions',
  authMiddleware,
  requireRole('SUPER_ADMIN'),
  [
    param('id').isUUID(),
    body('permissions').isArray(),
    body('permissions.*.resource').trim().notEmpty(),
    body('permissions.*.action').isIn(['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'MANAGE']),
  ],
  validateRequest,
  userController.updatePermissions
);

router.delete('/:id',
  authMiddleware,
  requirePermission('users', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  userController.delete
);

export const userRoutes = router;