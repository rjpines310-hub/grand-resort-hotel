import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { restaurantController } from '../controllers/restaurantController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/categories',
  authMiddleware,
  requirePermission('restaurant', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('description').optional().trim(),
    body('image').optional().isURL(),
    body('sortOrder').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  restaurantController.createCategory
);

router.get('/categories',
  authMiddleware,
  requirePermission('restaurant', 'VIEW'),
  [query('propertyId').optional().isUUID()],
  validateRequest,
  restaurantController.listCategories
);

router.put('/categories/:id',
  authMiddleware,
  requirePermission('restaurant', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('image').optional().isURL(),
    body('isActive').optional().isBoolean(),
    body('sortOrder').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  restaurantController.updateCategory
);

router.delete('/categories/:id',
  authMiddleware,
  requirePermission('restaurant', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  restaurantController.deleteCategory
);

router.post('/items',
  authMiddleware,
  requirePermission('restaurant', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('categoryId').isUUID(),
    body('name').trim().notEmpty(),
    body('description').optional().trim(),
    body('price').isNumeric(),
    body('image').optional().isURL(),
    body('isAvailable').optional().isBoolean(),
    body('isVegetarian').optional().isBoolean(),
    body('isVegan').optional().isBoolean(),
    body('isGlutenFree').optional().isBoolean(),
    body('allergens').optional().isArray(),
    body('calories').optional().isInt({ min: 0 }),
    body('prepTimeMins').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  restaurantController.createItem
);

router.get('/items',
  authMiddleware,
  requirePermission('restaurant', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
    query('categoryId').optional().isUUID(),
    query('isAvailable').optional().isBoolean(),
  ],
  validateRequest,
  restaurantController.listItems
);

router.put('/items/:id',
  authMiddleware,
  requirePermission('restaurant', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('price').optional().isNumeric(),
    body('image').optional().isURL(),
    body('isAvailable').optional().isBoolean(),
    body('isVegetarian').optional().isBoolean(),
    body('isVegan').optional().isBoolean(),
    body('isGlutenFree').optional().isBoolean(),
    body('allergens').optional().isArray(),
    body('calories').optional().isInt({ min: 0 }),
    body('prepTimeMins').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  restaurantController.updateItem
);

router.delete('/items/:id',
  authMiddleware,
  requirePermission('restaurant', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  restaurantController.deleteItem
);

router.post('/orders',
  authMiddleware,
  requirePermission('restaurant', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('reservationId').optional().isUUID(),
    body('guestId').optional().isUUID(),
    body('tableNumber').optional().trim(),
    body('roomNumber').optional().trim(),
    body('type').isIn(['RESTAURANT', 'ROOM_SERVICE']),
    body('items').isArray({ min: 1 }),
    body('items.*.itemId').isUUID(),
    body('items.*.quantity').isInt({ min: 1 }),
    body('items.*.specialRequests').optional().trim(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  restaurantController.createOrder
);

router.get('/orders',
  authMiddleware,
  requirePermission('restaurant', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('propertyId').optional().isUUID(),
    query('status').optional().isIn(['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
    query('type').optional().isIn(['RESTAURANT', 'ROOM_SERVICE']),
    query('reservationId').optional().isUUID(),
  ],
  validateRequest,
  restaurantController.listOrders
);

router.get('/orders/:id',
  authMiddleware,
  requirePermission('restaurant', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  restaurantController.getOrder
);

router.put('/orders/:id',
  authMiddleware,
  requirePermission('restaurant', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
    body('notes').optional().trim(),
  ],
  validateRequest,
  restaurantController.updateOrder
);

router.post('/orders/:id/items/:itemId/status',
  authMiddleware,
  requirePermission('restaurant', 'EDIT'),
  [
    param('id').isUUID(),
    param('itemId').isUUID(),
    body('status').isIn(['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  ],
  validateRequest,
  restaurantController.updateOrderItemStatus
);

export const restaurantRoutes = router;