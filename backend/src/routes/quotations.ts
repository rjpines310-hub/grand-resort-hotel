import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { quotationController } from '../controllers/quotationController';
import { authMiddleware, requirePermission } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('quotations', 'CREATE'),
  [
    body('inquiryId').isUUID(),
    body('checkInDate').optional().isISO8601(),
    body('checkOutDate').optional().isISO8601(),
    body('adults').optional().isInt({ min: 1 }).toInt(),
    body('children').optional().isInt({ min: 0 }).toInt(),
    body('items').isArray({ min: 1 }).withMessage('Add at least one room line'),
    body('items.*.roomTypeId').isUUID().withMessage('Choose a room type for every line'),
    body('items.*.quantity').isInt({ min: 1, max: 50 }).toInt(),
    body('items.*.nightlyRate').optional({ values: 'null' }).custom(v => v === '' || Number(v) >= 0).withMessage('Nightly rate must be positive'),
    body('items.*.discount').optional().isFloat({ min: 0 }).toFloat(),
    body('validUntil').optional({ values: 'falsy' }).isISO8601(),
    body('notes').optional().trim(),
    body('terms').optional().trim(),
  ],
  validateRequest,
  quotationController.create
);

router.get('/',
  authMiddleware,
  requirePermission('quotations', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVISED']),
    query('search').optional().trim(),
  ],
  validateRequest,
  quotationController.list
);

router.get('/stats',
  authMiddleware,
  requirePermission('quotations', 'VIEW'),
  quotationController.getStats
);

router.get('/:id',
  authMiddleware,
  requirePermission('quotations', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  quotationController.getById
);

router.get('/reference/:reference',
  [param('reference').trim().notEmpty()],
  validateRequest,
  quotationController.getByReference
);

router.put('/:id',
  authMiddleware,
  requirePermission('quotations', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVISED']),
    body('validUntil').optional().isISO8601(),
    body('notes').optional().trim(),
    body('terms').optional().trim(),
  ],
  validateRequest,
  quotationController.update
);

router.post('/:id/send',
  authMiddleware,
  requirePermission('quotations', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  quotationController.send
);

router.post('/:id/revise',
  authMiddleware,
  requirePermission('quotations', 'CREATE'),
  [
    param('id').isUUID(),
    body('items').isArray({ min: 1 }).withMessage('Add at least one room line'),
    body('items.*.roomTypeId').isUUID(),
    body('items.*.quantity').isInt({ min: 1, max: 50 }).toInt(),
    body('items.*.nightlyRate').optional({ values: 'null' }).custom(v => v === '' || Number(v) >= 0),
    body('items.*.discount').optional().isFloat({ min: 0 }).toFloat(),
    body('validUntil').optional({ values: 'falsy' }).isISO8601(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  quotationController.revise
);

router.post('/:id/accept',
  [param('id').isUUID()],
  validateRequest,
  quotationController.accept
);

router.post('/:id/decline',
  [param('id').isUUID(), body('reason').optional().trim().isLength({ max: 1000 })],
  validateRequest,
  quotationController.decline
);

router.get('/:id/pdf',
  authMiddleware,
  requirePermission('quotations', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  quotationController.generatePDF
);

router.delete('/:id',
  authMiddleware,
  requirePermission('quotations', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  quotationController.delete
);

export const quotationRoutes = router;