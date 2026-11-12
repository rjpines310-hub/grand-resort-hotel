import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { seasonalRateController } from '../controllers/seasonalRateController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('seasonalRates', 'CREATE'),
  [
    body('roomTypeId').optional().isUUID(),
    body('ratePlanId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('rate').isNumeric(),
    body('minStay').optional().isInt({ min: 1 }),
    body('maxStay').optional().isInt({ min: 1 }),
  ],
  validateRequest,
  seasonalRateController.create
);

router.get('/',
  authMiddleware,
  requirePermission('seasonalRates', 'VIEW'),
  [
    query('roomTypeId').optional().isUUID(),
    query('ratePlanId').optional().isUUID(),
    query('isActive').optional().isBoolean(),
  ],
  validateRequest,
  seasonalRateController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('seasonalRates', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  seasonalRateController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('seasonalRates', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('startDate').optional().isISO8601(),
    body('endDate').optional().isISO8601(),
    body('rate').optional().isNumeric(),
    body('minStay').optional().isInt({ min: 1 }),
    body('maxStay').optional().isInt({ min: 1 }),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  seasonalRateController.update
);

router.delete('/:id',
  authMiddleware,
  requirePermission('seasonalRates', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  seasonalRateController.delete
);

export const seasonalRateRoutes = router;