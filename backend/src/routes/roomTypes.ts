import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { roomTypeController } from '../controllers/roomTypeController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('roomTypes', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('name').trim().notEmpty(),
    body('code').trim().notEmpty(),
    body('description').optional().trim(),
    body('capacityAdults').isInt({ min: 1 }),
    body('capacityChildren').optional().isInt({ min: 0 }),
    body('maxOccupancy').isInt({ min: 1 }),
    body('bedConfiguration').optional().trim(),
    body('sizeSqm').optional().isNumeric(),
    body('baseRate').isNumeric(),
    body('weekendRate').optional().isNumeric(),
    body('holidayRate').optional().isNumeric(),
    body('peakSeasonRate').optional().isNumeric(),
    body('amenities').optional().isArray(),
    body('images').optional().isArray(),
    body('sortOrder').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  roomTypeController.create
);

router.get('/',
  authMiddleware,
  requirePermission('roomTypes', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('propertyId').optional().isUUID(),
    query('isActive').optional().isBoolean(),
  ],
  validateRequest,
  roomTypeController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('roomTypes', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  roomTypeController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('roomTypes', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('code').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('capacityAdults').optional().isInt({ min: 1 }),
    body('capacityChildren').optional().isInt({ min: 0 }),
    body('maxOccupancy').optional().isInt({ min: 1 }),
    body('bedConfiguration').optional().trim(),
    body('sizeSqm').optional().isNumeric(),
    body('baseRate').optional().isNumeric(),
    body('weekendRate').optional().isNumeric(),
    body('holidayRate').optional().isNumeric(),
    body('peakSeasonRate').optional().isNumeric(),
    body('amenities').optional().isArray(),
    body('images').optional().isArray(),
    body('isActive').optional().isBoolean(),
    body('sortOrder').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  roomTypeController.update
);

router.delete('/:id',
  authMiddleware,
  requirePermission('roomTypes', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  roomTypeController.delete
);

export const roomTypeRoutes = router;