import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { paymentController } from '../controllers/paymentController';
import { authMiddleware, requirePermission } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('payments', 'CREATE'),
  [
    body('reservationId').isUUID(),
    body('amount').isFloat({ gt: 0 }).withMessage('Amount must be greater than zero').toFloat(),
    body('method').isIn(['ONLINE', 'CASH', 'CARD', 'BANK_TRANSFER', 'GCASH', 'MAYA', 'OTHER']),
    body('type').isIn(['DOWN_PAYMENT', 'FULL_PAYMENT', 'BALANCE_PAYMENT', 'ADDITIONAL_CHARGES']),
    body('gatewayRef').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
    body('description').optional().trim().isLength({ max: 500 }),
  ],
  validateRequest,
  paymentController.create
);

router.get('/',
  authMiddleware,
  requirePermission('payments', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('reservationId').optional().isUUID(),
    query('status').optional().isIn(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'EXPIRED']),
    query('method').optional().isIn(['ONLINE', 'CASH', 'CARD', 'BANK_TRANSFER', 'GCASH', 'MAYA', 'OTHER']),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  paymentController.list
);

router.get('/stats',
  authMiddleware,
  requirePermission('payments', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  paymentController.getStats
);

router.get('/:id',
  authMiddleware,
  requirePermission('payments', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  paymentController.getById
);

router.post('/:id/process',
  authMiddleware,
  requirePermission('payments', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  paymentController.process
);

router.post('/:id/complete',
  authMiddleware,
  requirePermission('payments', 'EDIT'),
  [param('id').isUUID(), body('gatewayRef').optional().trim(), body('gatewayResponse').optional().isObject()],
  validateRequest,
  paymentController.complete
);

router.post('/:id/fail',
  authMiddleware,
  requirePermission('payments', 'EDIT'),
  [param('id').isUUID(), body('reason').trim().notEmpty()],
  validateRequest,
  paymentController.fail
);

router.post('/:id/refund',
  authMiddleware,
  requirePermission('payments', 'EDIT'),
  [
    param('id').isUUID(),
    body('amount').isFloat({ gt: 0 }).toFloat(),
    body('reason').trim().notEmpty().withMessage('A refund reason is required'),
  ],
  validateRequest,
  paymentController.refund
);

router.post('/webhook/paymongo',
  paymentController.paymongoWebhook
);

export const paymentRoutes = router;