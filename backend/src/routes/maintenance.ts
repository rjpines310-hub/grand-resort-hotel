import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { maintenanceController } from '../controllers/maintenanceController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/tasks',
  authMiddleware,
  requirePermission('maintenance', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS', 'COMPLETED', 'CANCELLED']),
    query('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    query('roomId').optional().isUUID(),
    query('assignedToId').optional().isUUID(),
    query('category').optional().trim(),
  ],
  validateRequest,
  maintenanceController.listTasks
);

router.get('/tasks/:id',
  authMiddleware,
  requirePermission('maintenance', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  maintenanceController.getTask
);

router.post('/tasks',
  authMiddleware,
  requirePermission('maintenance', 'CREATE'),
  [
    body('roomId').optional().isUUID(),
    body('title').trim().notEmpty(),
    body('description').trim().notEmpty(),
    body('category').trim().notEmpty(),
    body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    body('assignedToId').optional().isUUID(),
    body('estimatedCost').optional().isNumeric(),
    body('images').optional().isArray(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  maintenanceController.createTask
);

router.put('/tasks/:id',
  authMiddleware,
  requirePermission('maintenance', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS', 'COMPLETED', 'CANCELLED']),
    body('assignedToId').optional().isUUID(),
    body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    body('estimatedCost').optional().isNumeric(),
    body('actualCost').optional().isNumeric(),
    body('images').optional().isArray(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  maintenanceController.updateTask
);

router.post('/tasks/:id/start',
  authMiddleware,
  requirePermission('maintenance', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  maintenanceController.startTask
);

router.post('/tasks/:id/complete',
  authMiddleware,
  requirePermission('maintenance', 'EDIT'),
  [param('id').isUUID(), body('actualCost').optional().isNumeric(), body('notes').optional().trim()],
  validateRequest,
  maintenanceController.completeTask
);

router.get('/categories',
  authMiddleware,
  requirePermission('maintenance', 'VIEW'),
  maintenanceController.getCategories
);

export const maintenanceRoutes = router;