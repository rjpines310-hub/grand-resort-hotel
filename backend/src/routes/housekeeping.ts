import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { housekeepingController } from '../controllers/housekeepingController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/tasks',
  authMiddleware,
  requirePermission('housekeeping', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['DIRTY', 'ASSIGNED', 'CLEANING', 'INSPECTION', 'READY']),
    query('roomId').optional().isUUID(),
    query('assignedToId').optional().isUUID(),
    query('date').optional().isISO8601(),
  ],
  validateRequest,
  housekeepingController.listTasks
);

router.get('/tasks/:id',
  authMiddleware,
  requirePermission('housekeeping', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  housekeepingController.getTask
);

router.post('/tasks',
  authMiddleware,
  requirePermission('housekeeping', 'CREATE'),
  [
    body('roomId').isUUID(),
    body('priority').optional().isInt({ min: 0, max: 10 }),
    body('assignedToId').optional().isUUID(),
    body('checklist').optional().isObject(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  housekeepingController.createTask
);

router.put('/tasks/:id',
  authMiddleware,
  requirePermission('housekeeping', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['DIRTY', 'ASSIGNED', 'CLEANING', 'INSPECTION', 'READY']),
    body('assignedToId').optional().isUUID(),
    body('priority').optional().isInt({ min: 0, max: 10 }),
    body('checklist').optional().isObject(),
    body('inspectionPassed').optional().isBoolean(),
    body('inspectionNotes').optional().trim(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  housekeepingController.updateTask
);

router.post('/tasks/:id/start',
  authMiddleware,
  requirePermission('housekeeping', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  housekeepingController.startTask
);

router.post('/tasks/:id/complete',
  authMiddleware,
  requirePermission('housekeeping', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  housekeepingController.completeTask
);

router.post('/tasks/:id/inspect',
  authMiddleware,
  requirePermission('housekeeping', 'EDIT'),
  [param('id').isUUID(), body('passed').isBoolean(), body('notes').optional().trim()],
  validateRequest,
  housekeepingController.inspectTask
);

router.get('/schedule',
  authMiddleware,
  requirePermission('housekeeping', 'VIEW'),
  [
    query('date').optional().isISO8601(),
    query('roomId').optional().isUUID(),
  ],
  validateRequest,
  housekeepingController.getSchedule
);

router.get('/lost-and-found',
  authMiddleware,
  requirePermission('housekeeping', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['STORED', 'CLAIMED', 'DISPOSED']),
  ],
  validateRequest,
  housekeepingController.listLostAndFound
);

router.post('/lost-and-found',
  authMiddleware,
  requirePermission('housekeeping', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('roomId').optional().isUUID(),
    body('itemName').trim().notEmpty(),
    body('description').optional().trim(),
    body('foundById').isUUID(),
  ],
  validateRequest,
  housekeepingController.createLostAndFound
);

router.put('/lost-and-found/:id',
  authMiddleware,
  requirePermission('housekeeping', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['STORED', 'CLAIMED', 'DISPOSED']),
    body('returnedTo').optional().trim(),
  ],
  validateRequest,
  housekeepingController.updateLostAndFound
);

export const housekeepingRoutes = router;