import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { notificationController } from '../controllers/notificationController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/',
  authMiddleware,
  requirePermission('notifications', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['PENDING', 'SENT', 'FAILED', 'READ']),
    query('type').optional().isIn(['EMAIL', 'SMS', 'IN_APP', 'PUSH']),
  ],
  validateRequest,
  notificationController.list
);

router.get('/unread-count',
  authMiddleware,
  notificationController.getUnreadCount
);

router.post('/',
  authMiddleware,
  requirePermission('notifications', 'CREATE'),
  [
    body('userId').optional().isUUID(),
    body('guestId').optional().isUUID(),
    body('type').isIn(['EMAIL', 'SMS', 'IN_APP', 'PUSH']),
    body('title').trim().notEmpty(),
    body('message').trim().notEmpty(),
    body('data').optional().isObject(),
  ],
  validateRequest,
  notificationController.create
);

router.put('/:id/read',
  authMiddleware,
  [param('id').isUUID()],
  validateRequest,
  notificationController.markAsRead
);

router.put('/read-all',
  authMiddleware,
  notificationController.markAllAsRead
);

router.get('/templates',
  authMiddleware,
  requirePermission('notifications', 'VIEW'),
  notificationController.listTemplates
);

router.post('/templates',
  authMiddleware,
  requirePermission('notifications', 'CREATE'),
  [
    body('name').trim().notEmpty(),
    body('type').isIn(['EMAIL', 'SMS', 'IN_APP', 'PUSH']),
    body('subject').optional().trim(),
    body('content').trim().notEmpty(),
    body('variables').optional().isArray(),
  ],
  validateRequest,
  notificationController.createTemplate
);

router.put('/templates/:id',
  authMiddleware,
  requirePermission('notifications', 'EDIT'),
  [param('id').isUUID(), body('subject').optional().trim(), body('content').optional().trim(), body('variables').optional().isArray()],
  validateRequest,
  notificationController.updateTemplate
);

router.delete('/templates/:id',
  authMiddleware,
  requirePermission('notifications', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  notificationController.deleteTemplate
);

export const notificationRoutes = router;