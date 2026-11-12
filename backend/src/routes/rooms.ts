import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { roomController } from '../controllers/roomController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('rooms', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('roomTypeId').isUUID(),
    body('number').trim().notEmpty(),
    body('name').optional().trim(),
    body('buildingId').optional().isUUID(),
    body('floorId').optional().isUUID(),
    body('capacity').optional().isInt({ min: 1 }).toInt(),
    body('amenities').optional().isArray(),
    body('images').optional().isArray(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  roomController.create
);

router.get('/',
  authMiddleware,
  requirePermission('rooms', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('propertyId').optional().isUUID(),
    query('roomTypeId').optional().isUUID(),
    query('status').optional().isIn(['AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING', 'INSPECTED', 'MAINTENANCE', 'OUT_OF_ORDER']),
    query('search').optional().trim(),
  ],
  validateRequest,
  roomController.list
);

router.get('/inventory',
  authMiddleware,
  requirePermission('rooms', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
    query('startDate').isISO8601(),
    query('endDate').isISO8601(),
  ],
  validateRequest,
  roomController.getInventory
);

router.get('/:id',
  authMiddleware,
  requirePermission('rooms', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  roomController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('rooms', 'EDIT'),
  [
    param('id').isUUID(),
    body('roomTypeId').optional().isUUID(),
    body('number').optional().trim().notEmpty(),
    body('name').optional().trim(),
    body('buildingId').optional().isUUID(),
    body('floorId').optional().isUUID(),
    body('capacity').optional().isInt({ min: 1 }),
    body('status').optional().isIn(['AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING', 'INSPECTED', 'MAINTENANCE', 'OUT_OF_ORDER']),
    body('amenities').optional().isArray(),
    body('images').optional().isArray(),
    body('notes').optional().trim(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  roomController.update
);

router.put('/:id/status',
  authMiddleware,
  requirePermission('rooms', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').isIn(['AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING', 'INSPECTED', 'MAINTENANCE', 'OUT_OF_ORDER']),
  ],
  validateRequest,
  roomController.updateStatus
);

router.post('/:id/block',
  authMiddleware,
  requirePermission('rooms', 'EDIT'),
  [
    param('id').isUUID(),
    body('startDate').isISO8601(),
    body('endDate').isISO8601(),
    body('reason').trim().notEmpty(),
    body('type').trim().notEmpty(),
  ],
  validateRequest,
  roomController.blockInventory
);

router.delete('/:id/block/:blockId',
  authMiddleware,
  requirePermission('rooms', 'EDIT'),
  [param('id').isUUID(), param('blockId').isUUID()],
  validateRequest,
  roomController.unblockInventory
);

router.delete('/:id',
  authMiddleware,
  requirePermission('rooms', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  roomController.delete
);

export const roomRoutes = router;