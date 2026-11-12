import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { inquiryController } from '../controllers/inquiryController';
import { authMiddleware, optionalAuth, requirePermission } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/',
  optionalAuth,
  [
    body('propertyId').optional().isUUID(),
    body('checkInDate').isISO8601().withMessage('Choose a check-in date'),
    body('checkOutDate').isISO8601().withMessage('Choose a check-out date'),
    body('adults').isInt({ min: 1, max: 40 }).withMessage('At least one adult is required').toInt(),
    body('children').optional().isInt({ min: 0, max: 40 }).toInt(),
    body('rooms').isInt({ min: 1, max: 20 }).withMessage('Choose between 1 and 20 rooms').toInt(),
    body('guestName').trim().isLength({ min: 2, max: 120 }).withMessage('Please enter your full name'),
    body('guestEmail').isEmail().withMessage('Please enter a valid email').normalizeEmail({ gmail_remove_dots: false }),
    body('guestPhone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('preferredRoomTypeId').optional({ values: 'falsy' }).isUUID(),
    body('specialRequests').optional().trim().isLength({ max: 2000 }),
    // Honeypot: real users never fill this hidden field.
    body('website').custom(v => !v).withMessage('Invalid submission'),
  ],
  validateRequest,
  inquiryController.create
);

router.get('/',
  authMiddleware,
  requirePermission('inquiries', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['NEW', 'IN_PROGRESS', 'QUOTED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED']),
    query('search').optional().trim(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  inquiryController.list
);

router.get('/stats',
  authMiddleware,
  requirePermission('inquiries', 'VIEW'),
  inquiryController.getStats
);

router.get('/:id',
  authMiddleware,
  requirePermission('inquiries', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  inquiryController.getById
);

router.get('/reference/:reference',
  [param('reference').trim().notEmpty(), query('email').isEmail()],
  validateRequest,
  inquiryController.getByReference
);

router.put('/:id',
  authMiddleware,
  requirePermission('inquiries', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(['NEW', 'IN_PROGRESS', 'QUOTED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED']),
    body('assignedToId').optional().isUUID(),
    body('specialRequests').optional().trim(),
  ],
  validateRequest,
  inquiryController.update
);

router.post('/:id/messages',
  authMiddleware,
  requirePermission('inquiries', 'EDIT'),
  [
    param('id').isUUID(),
    body('content').trim().notEmpty(),
    body('isInternal').optional().isBoolean(),
  ],
  validateRequest,
  inquiryController.addMessage
);

router.post('/:id/notes',
  authMiddleware,
  requirePermission('inquiries', 'EDIT'),
  [
    param('id').isUUID(),
    body('content').trim().notEmpty(),
  ],
  validateRequest,
  inquiryController.addInternalNote
);

router.delete('/:id',
  authMiddleware,
  requirePermission('inquiries', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  inquiryController.delete
);

export const inquiryRoutes = router;