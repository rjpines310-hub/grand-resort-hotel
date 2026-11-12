import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { otaController } from '../controllers/otaController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/accounts',
  authMiddleware,
  requirePermission('ota', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('provider').isIn(['BOOKING_COM', 'AGODA', 'EXPEDIA', 'AIRBNB', 'OTHER']),
    body('name').trim().notEmpty(),
    body('credentials').isObject(),
  ],
  validateRequest,
  otaController.createAccount
);

router.get('/accounts',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [query('propertyId').optional().isUUID()],
  validateRequest,
  otaController.listAccounts
);

router.get('/accounts/:id',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  otaController.getAccount
);

router.put('/accounts/:id',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('credentials').optional().isObject(),
    body('isActive').optional().isBoolean(),
    body('syncEnabled').optional().isBoolean(),
  ],
  validateRequest,
  otaController.updateAccount
);

router.delete('/accounts/:id',
  authMiddleware,
  requirePermission('ota', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  otaController.deleteAccount
);

router.post('/accounts/:id/room-mappings',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [
    param('id').isUUID(),
    body('roomTypeId').isUUID(),
    body('externalRoomId').trim().notEmpty(),
    body('externalRoomName').optional().trim(),
  ],
  validateRequest,
  otaController.createRoomMapping
);

router.get('/accounts/:id/room-mappings',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  otaController.listRoomMappings
);

router.delete('/accounts/:id/room-mappings/:mappingId',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [param('id').isUUID(), param('mappingId').isUUID()],
  validateRequest,
  otaController.deleteRoomMapping
);

router.post('/accounts/:id/rate-mappings',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [
    param('id').isUUID(),
    body('ratePlanId').isUUID(),
    body('externalRateId').trim().notEmpty(),
    body('externalRateName').optional().trim(),
  ],
  validateRequest,
  otaController.createRateMapping
);

router.get('/accounts/:id/rate-mappings',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  otaController.listRateMappings
);

router.delete('/accounts/:id/rate-mappings/:mappingId',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [param('id').isUUID(), param('mappingId').isUUID()],
  validateRequest,
  otaController.deleteRateMapping
);

router.post('/accounts/:id/sync',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [
    param('id').isUUID(),
    body('type').isIn(['AVAILABILITY', 'RATES', 'RESERVATIONS', 'ALL']),
  ],
  validateRequest,
  otaController.sync
);

router.get('/accounts/:id/sync-logs',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [param('id').isUUID(), query('limit').optional().isInt({ min: 1, max: 100 })],
  validateRequest,
  otaController.getSyncLogs
);

router.get('/reservations',
  authMiddleware,
  requirePermission('ota', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('otaAccountId').optional().isUUID(),
    query('imported').optional().isBoolean(),
  ],
  validateRequest,
  otaController.listReservations
);

router.post('/reservations/:id/import',
  authMiddleware,
  requirePermission('ota', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  otaController.importReservation
);

export const otaRoutes = router;