import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { ratePlanController } from '../controllers/ratePlanController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('ratePlans', 'CREATE'),
  [
    body('roomTypeId').isUUID(),
    body('name').trim().notEmpty(),
    body('code').trim().notEmpty(),
    body('description').optional().trim(),
    body('baseRate').isNumeric(),
    body('weekendRate').optional().isNumeric(),
    body('minStay').optional().isInt({ min: 1 }),
    body('maxStay').optional().isInt({ min: 1 }),
    body('cancellationPolicy').optional().trim(),
  ],
  validateRequest,
  ratePlanController.create
);

router.get('/',
  authMiddleware,
  requirePermission('ratePlans', 'VIEW'),
  [query('roomTypeId').optional().isUUID()],
  validateRequest,
  ratePlanController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('ratePlans', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  ratePlanController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('ratePlans', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('code').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('baseRate').optional().isNumeric(),
    body('weekendRate').optional().isNumeric(),
    body('minStay').optional().isInt({ min: 1 }),
    body('maxStay').optional().isInt({ min: 1 }),
    body('cancellationPolicy').optional().trim(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  ratePlanController.update
);

router.delete('/:id',
  authMiddleware,
  requirePermission('ratePlans', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  ratePlanController.delete
);

export const ratePlanRoutes = router;