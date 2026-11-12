import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { guestController } from '../controllers/guestController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  authMiddleware,
  requirePermission('guests', 'CREATE'),
  [
    body('firstName').trim().notEmpty(),
    body('lastName').trim().notEmpty(),
    body('email').isEmail().normalizeEmail(),
    body('phone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('address').optional().trim(),
    body('city').optional().trim(),
    body('country').optional().trim(),
    body('postalCode').optional().trim(),
    body('dateOfBirth').optional().isISO8601(),
    body('nationality').optional().trim(),
    body('classification').optional().isIn(['REGULAR', 'VIP', 'CORPORATE', 'GOVERNMENT', 'LOYALTY_MEMBER']),
    body('vipNotes').optional().trim(),
    body('preferences').optional().isObject(),
    body('marketingConsent').optional().isBoolean(),
  ],
  validateRequest,
  guestController.create
);

router.get('/',
  authMiddleware,
  requirePermission('guests', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().trim(),
    query('classification').optional().isIn(['REGULAR', 'VIP', 'CORPORATE', 'GOVERNMENT', 'LOYALTY_MEMBER']),
  ],
  validateRequest,
  guestController.list
);

router.get('/:id',
  authMiddleware,
  requirePermission('guests', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  guestController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('guests', 'EDIT'),
  [
    param('id').isUUID(),
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional().trim().notEmpty(),
    body('email').optional().isEmail().normalizeEmail(),
    body('phone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('address').optional().trim(),
    body('city').optional().trim(),
    body('country').optional().trim(),
    body('postalCode').optional().trim(),
    body('dateOfBirth').optional().isISO8601(),
    body('nationality').optional().trim(),
    body('classification').optional().isIn(['REGULAR', 'VIP', 'CORPORATE', 'GOVERNMENT', 'LOYALTY_MEMBER']),
    body('vipNotes').optional().trim(),
    body('preferences').optional().isObject(),
    body('marketingConsent').optional().isBoolean(),
  ],
  validateRequest,
  guestController.update
);

router.post('/:id/documents',
  authMiddleware,
  requirePermission('guests', 'EDIT'),
  [
    param('id').isUUID(),
    body('type').isIn(['PASSPORT', 'DRIVERS_LICENSE', 'NATIONAL_ID', 'OTHER']),
    body('number').trim().notEmpty(),
    body('expiryDate').optional().isISO8601(),
    body('frontImage').optional().isURL(),
    body('backImage').optional().isURL(),
  ],
  validateRequest,
  guestController.addDocument
);

router.delete('/:id/documents/:docId',
  authMiddleware,
  requirePermission('guests', 'EDIT'),
  [param('id').isUUID(), param('docId').isUUID()],
  validateRequest,
  guestController.removeDocument
);

router.post('/:id/notes',
  authMiddleware,
  requirePermission('guests', 'EDIT'),
  [
    param('id').isUUID(),
    body('content').trim().notEmpty(),
    body('isPrivate').optional().isBoolean(),
  ],
  validateRequest,
  guestController.addNote
);

router.post('/:id/communications',
  authMiddleware,
  requirePermission('guests', 'EDIT'),
  [
    param('id').isUUID(),
    body('type').isIn(['EMAIL', 'SMS', 'IN_APP', 'PUSH']),
    body('subject').trim().notEmpty(),
    body('content').trim().notEmpty(),
    body('direction').isIn(['INBOUND', 'OUTBOUND']),
  ],
  validateRequest,
  guestController.addCommunication
);

router.get('/:id/history',
  authMiddleware,
  requirePermission('guests', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  guestController.getHistory
);

router.delete('/:id',
  authMiddleware,
  requirePermission('guests', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  guestController.delete
);

export const guestRoutes = router;