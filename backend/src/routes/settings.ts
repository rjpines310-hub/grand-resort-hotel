import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { settingController } from '../controllers/settingController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/',
  authMiddleware,
  requirePermission('settings', 'VIEW'),
  [query('propertyId').optional().isUUID()],
  validateRequest,
  settingController.list
);

router.get('/:key',
  authMiddleware,
  requirePermission('settings', 'VIEW'),
  [param('key').trim().notEmpty(), query('propertyId').optional().isUUID()],
  validateRequest,
  settingController.get
);

router.put('/',
  authMiddleware,
  requirePermission('settings', 'EDIT'),
  [body('settings').isObject(), body('propertyId').optional().isUUID()],
  validateRequest,
  settingController.bulkUpdate
);

router.put('/:key',
  authMiddleware,
  requirePermission('settings', 'EDIT'),
  [param('key').trim().notEmpty(), body('value').notEmpty(), body('description').optional().trim(), body('isPublic').optional().isBoolean(), query('propertyId').optional().isUUID()],
  validateRequest,
  settingController.update
);

router.get('/public/:propertyId',
  settingController.getPublicSettings
);

export const settingRoutes = router;