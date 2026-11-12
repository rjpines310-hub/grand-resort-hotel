import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { promotionController } from '../controllers/promotionController';
import { authMiddleware, requirePermission } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('promotions', 'CREATE'),
  [
    body('roomTypeId').optional({ values: 'falsy' }).isUUID(),
    body('code').trim().matches(/^[A-Za-z0-9_-]{3,30}$/).withMessage('Code must be 3–30 letters, numbers, dashes or underscores'),
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('isActive').optional().isBoolean(),
    body('description').optional().trim(),
    body('discountType').isIn(['PERCENTAGE', 'FIXED']),
    body('discountValue').isFloat({ gt: 0 }).withMessage('Discount must be greater than zero').toFloat(),
    body('minStay').optional().isInt({ min: 1 }).toInt(),
    body('maxStay').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('bookingWindowStart').optional({ values: 'falsy' }).isISO8601(),
    body('bookingWindowEnd').optional({ values: 'falsy' }).isISO8601(),
    body('maxUses').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
  ],
  validateRequest,
  promotionController.create
);

router.get('/',
  authMiddleware,
  requirePermission('promotions', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('roomTypeId').optional().isUUID(),
    query('isActive').optional().isBoolean(),
    query('state').optional().isIn(['live', 'scheduled', 'expired']),
    query('search').optional().trim(),
  ],
  validateRequest,
  promotionController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('promotions', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  promotionController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('promotions', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('discountType').optional().isIn(['PERCENTAGE', 'FIXED']),
    body('discountValue').optional().isFloat({ gt: 0 }).toFloat(),
    body('roomTypeId').optional({ values: 'null' }),
    body('minStay').optional().isInt({ min: 1 }).toInt(),
    body('maxStay').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    body('startDate').optional().isISO8601(),
    body('endDate').optional().isISO8601(),
    body('bookingWindowStart').optional({ values: 'falsy' }).isISO8601(),
    body('bookingWindowEnd').optional({ values: 'falsy' }).isISO8601(),
    body('maxUses').optional({ values: 'falsy' }).isInt({ min: 1 }).toInt(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  promotionController.update
);

router.delete('/:id',
  authMiddleware,
  requirePermission('promotions', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  promotionController.delete
);

router.post('/validate',
  [
    body('code').trim().notEmpty(),
    body('roomTypeId').isUUID(),
    body('checkInDate').isISO8601(),
    body('checkOutDate').isISO8601(),
  ],
  validateRequest,
  promotionController.validate
);

export const promotionRoutes = router;