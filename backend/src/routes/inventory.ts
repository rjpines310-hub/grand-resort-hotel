import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { inventoryController } from '../controllers/inventoryController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/categories',
  authMiddleware,
  requirePermission('inventory', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('description').optional().trim(),
  ],
  validateRequest,
  inventoryController.createCategory
);

router.get('/categories',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [query('propertyId').optional().isUUID()],
  validateRequest,
  inventoryController.listCategories
);

router.put('/categories/:id',
  authMiddleware,
  requirePermission('inventory', 'EDIT'),
  [param('id').isUUID(), body('name').optional().trim().notEmpty(), body('description').optional().trim()],
  validateRequest,
  inventoryController.updateCategory
);

router.delete('/categories/:id',
  authMiddleware,
  requirePermission('inventory', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  inventoryController.deleteCategory
);

router.post('/items',
  authMiddleware,
  requirePermission('inventory', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('categoryId').isUUID(),
    body('supplierId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('sku').optional().trim(),
    body('unit').trim().notEmpty(),
    body('costPrice').isNumeric(),
    body('sellPrice').optional().isNumeric(),
    body('currentStock').optional().isNumeric(),
    body('minStock').optional().isNumeric(),
    body('maxStock').optional().isNumeric(),
    body('reorderPoint').optional().isNumeric(),
  ],
  validateRequest,
  inventoryController.createItem
);

router.get('/items',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
    query('categoryId').optional().isUUID(),
    query('supplierId').optional().isUUID(),
    query('lowStock').optional().isBoolean(),
  ],
  validateRequest,
  inventoryController.listItems
);

router.get('/items/:id',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  inventoryController.getItem
);

router.put('/items/:id',
  authMiddleware,
  requirePermission('inventory', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('sku').optional().trim(),
    body('unit').optional().trim(),
    body('costPrice').optional().isNumeric(),
    body('sellPrice').optional().isNumeric(),
    body('minStock').optional().isNumeric(),
    body('maxStock').optional().isNumeric(),
    body('reorderPoint').optional().isNumeric(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  inventoryController.updateItem
);

router.post('/items/:id/adjust',
  authMiddleware,
  requirePermission('inventory', 'EDIT'),
  [
    param('id').isUUID(),
    body('quantity').isNumeric(),
    body('type').isIn(['IN', 'OUT', 'ADJUSTMENT', 'WASTE', 'TRANSFER']),
    body('unitCost').optional().isNumeric(),
    body('reference').optional().trim(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  inventoryController.adjustStock
);

router.get('/items/:id/movements',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [param('id').isUUID(), query('limit').optional().isInt({ min: 1, max: 100 })],
  validateRequest,
  inventoryController.getMovements
);

router.post('/suppliers',
  authMiddleware,
  requirePermission('inventory', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('contactPerson').optional().trim(),
    body('email').optional().isEmail(),
    body('phone').optional().trim(),
    body('address').optional().trim(),
    body('paymentTerms').optional().trim(),
  ],
  validateRequest,
  inventoryController.createSupplier
);

router.get('/suppliers',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [query('propertyId').optional().isUUID()],
  validateRequest,
  inventoryController.listSuppliers
);

router.put('/suppliers/:id',
  authMiddleware,
  requirePermission('inventory', 'EDIT'),
  [param('id').isUUID(), body('name').optional().trim().notEmpty(), body('contactPerson').optional().trim(), body('email').optional().isEmail(), body('phone').optional().trim(), body('address').optional().trim(), body('paymentTerms').optional().trim(), body('isActive').optional().isBoolean()],
  validateRequest,
  inventoryController.updateSupplier
);

router.post('/purchase-orders',
  authMiddleware,
  requirePermission('inventory', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('supplierId').isUUID(),
    body('items').isArray({ min: 1 }),
    body('items.*.itemId').isUUID(),
    body('items.*.quantity').isNumeric(),
    body('items.*.unitCost').isNumeric(),
    body('expectedAt').optional().isISO8601(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  inventoryController.createPurchaseOrder
);

router.get('/purchase-orders',
  authMiddleware,
  requirePermission('inventory', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('propertyId').optional().isUUID(),
    query('status').optional().isIn(['DRAFT', 'ORDERED', 'PARTIAL', 'RECEIVED', 'CANCELLED']),
  ],
  validateRequest,
  inventoryController.listPurchaseOrders
);

router.post('/purchase-orders/:id/receive',
  authMiddleware,
  requirePermission('inventory', 'EDIT'),
  [
    param('id').isUUID(),
    body('items').isArray({ min: 1 }),
    body('items.*.itemId').isUUID(),
    body('items.*.receivedQty').isNumeric(),
  ],
  validateRequest,
  inventoryController.receivePurchaseOrder
);

export const inventoryRoutes = router;