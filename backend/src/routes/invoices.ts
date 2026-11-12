import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { invoiceController } from '../controllers/invoiceController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('invoices', 'CREATE'),
  [
    body('reservationId').isUUID(),
    body('type').isIn(['PROFORMA', 'FINAL', 'FOLIO', 'CREDIT_NOTE']),
    body('items').isArray({ min: 1 }),
    body('items.*.description').trim().notEmpty(),
    body('items.*.quantity').isInt({ min: 1 }),
    body('items.*.unitPrice').isNumeric(),
    body('items.*.taxRate').optional().isNumeric(),
  ],
  validateRequest,
  invoiceController.create
);

router.get('/',
  authMiddleware,
  requirePermission('invoices', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('reservationId').optional().isUUID(),
    query('status').optional().isIn(['DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'VOID']),
  ],
  validateRequest,
  invoiceController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('invoices', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  invoiceController.getById
);

router.post('/:id/issue',
  authMiddleware,
  requirePermission('invoices', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  invoiceController.issue
);

router.post('/:id/void',
  authMiddleware,
  requirePermission('invoices', 'EDIT'),
  [param('id').isUUID(), body('reason').trim().notEmpty()],
  validateRequest,
  invoiceController.void
);

router.get('/:id/pdf',
  authMiddleware,
  requirePermission('invoices', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  invoiceController.generatePDF
);

export const invoiceRoutes = router;