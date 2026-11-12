import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { reservationController } from '../controllers/reservationController';
import { authMiddleware, requirePermission } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'];
const PAYMENT_METHODS = ['ONLINE', 'CASH', 'CARD', 'BANK_TRANSFER', 'GCASH', 'MAYA', 'OTHER'];

const stayValidators = [
  body('propertyId').optional().isUUID(),
  body('roomTypeId').isUUID().withMessage('Choose a room type'),
  body('checkInDate').isISO8601().withMessage('Enter a valid check-in date'),
  body('checkOutDate').isISO8601().withMessage('Enter a valid check-out date'),
  body('rooms').optional().isInt({ min: 1, max: 20 }).toInt(),
  body('ratePlanId').optional({ values: 'falsy' }).isUUID(),
  body('promotionCode').optional({ values: 'falsy' }).trim().isLength({ max: 40 }),
];

router.post('/quote',
  authMiddleware,
  requirePermission('reservations', 'VIEW'),
  stayValidators,
  validateRequest,
  reservationController.quote
);

router.post('/',
  authMiddleware,
  requirePermission('reservations', 'CREATE'),
  [
    ...stayValidators,
    body('guestId').optional({ values: 'falsy' }).isUUID(),
    body('guest').optional().isObject(),
    body('guest.firstName').if(body('guest').exists()).trim().notEmpty().withMessage('Guest first name is required'),
    body('guest.lastName').if(body('guest').exists()).trim().notEmpty().withMessage('Guest last name is required'),
    body('guest.email').if(body('guest').exists()).isEmail().withMessage('Enter a valid guest email').normalizeEmail({ gmail_remove_dots: false }),
    body('guest.phone').optional({ values: 'falsy' }).matches(/^\+?[0-9][0-9\s\-()]{6,20}$/).withMessage('Enter a valid phone number'),
    body('adults').isInt({ min: 1, max: 40 }).toInt(),
    body('children').optional().isInt({ min: 0, max: 40 }).toInt(),
    body('roomIds').optional().isArray(),
    body('roomIds.*').isUUID(),
    body('source').optional().isIn(['DIRECT', 'WALK_IN', 'PHONE', 'EMAIL', 'WEBSITE', 'CORPORATE', 'TRAVEL_AGENT', 'OTA']),
    body('specialRequests').optional().trim().isLength({ max: 2000 }),
  ],
  validateRequest,
  reservationController.create
);

router.get('/',
  authMiddleware,
  requirePermission('reservations', 'VIEW'),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().custom(v => String(v).split(',').every(s => STATUSES.includes(s))),
    query('search').optional().trim(),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('propertyId').optional().isUUID(),
    query('sortBy').optional().isIn(['createdAt', 'checkInDate', 'checkOutDate', 'total', 'reference']),
    query('sortOrder').optional().isIn(['asc', 'desc']),
  ],
  validateRequest,
  reservationController.list
);

router.get('/calendar',
  authMiddleware,
  requirePermission('reservations', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
    query('startDate').isISO8601(),
    query('endDate').isISO8601(),
    query('roomTypeId').optional().isUUID(),
  ],
  validateRequest,
  reservationController.getCalendar
);

router.get('/stats',
  authMiddleware,
  requirePermission('reservations', 'VIEW'),
  reservationController.getStats
);

// Public: guests look up their booking with reference + email.
router.get('/reference/:reference',
  [param('reference').trim().notEmpty(), query('email').isEmail()],
  validateRequest,
  reservationController.getByReference
);

router.get('/:id',
  authMiddleware,
  requirePermission('reservations', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  reservationController.getById
);

router.put('/:id',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [
    param('id').isUUID(),
    body('status').optional().isIn(STATUSES),
    body('checkInDate').optional().isISO8601(),
    body('checkOutDate').optional().isISO8601(),
    body('adults').optional().isInt({ min: 1 }).toInt(),
    body('children').optional().isInt({ min: 0 }).toInt(),
    body('specialRequests').optional().trim(),
    body('assignedToId').optional({ nullable: true }).isUUID(),
  ],
  validateRequest,
  reservationController.update
);

router.post('/:id/assign-room',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), body('roomId').isUUID()],
  validateRequest,
  reservationController.assignRoom
);

router.delete('/:id/assign-room/:roomId',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), param('roomId').isUUID()],
  validateRequest,
  reservationController.unassignRoom
);

router.post('/:id/check-in',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [
    param('id').isUUID(),
    body('roomId').optional().isUUID(),
    body('idVerified').optional().isBoolean(),
    body('idType').optional().trim(),
    body('idNumber').optional().trim(),
    body('depositAmount').optional().isFloat({ min: 0 }).toFloat(),
    body('notes').optional().trim(),
  ],
  validateRequest,
  reservationController.checkIn
);

router.post('/:id/check-out',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [
    param('id').isUUID(),
    body('settleBalance').optional().isBoolean(),
    body('paymentMethod').optional().isIn(PAYMENT_METHODS),
    body('notes').optional().trim(),
  ],
  validateRequest,
  reservationController.checkOut
);

router.post('/:id/cancel',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [
    param('id').isUUID(),
    body('reason').trim().notEmpty().withMessage('A cancellation reason is required'),
    body('refundAmount').optional().isFloat({ min: 0 }).toFloat(),
  ],
  validateRequest,
  reservationController.cancel
);

router.post('/:id/extend',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), body('newCheckOutDate').isISO8601()],
  validateRequest,
  reservationController.extend
);

router.post('/:id/change-room',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), body('currentRoomId').isUUID(), body('newRoomId').isUUID()],
  validateRequest,
  reservationController.changeRoom
);

router.post('/:id/add-guest',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), body('guestId').isUUID(), body('isPrimary').optional().isBoolean()],
  validateRequest,
  reservationController.addGuest
);

router.delete('/:id/remove-guest/:guestId',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), param('guestId').isUUID()],
  validateRequest,
  reservationController.removeGuest
);

router.post('/:id/notes',
  authMiddleware,
  requirePermission('reservations', 'EDIT'),
  [param('id').isUUID(), body('content').trim().notEmpty()],
  validateRequest,
  reservationController.addInternalNote
);

router.delete('/:id',
  authMiddleware,
  requirePermission('reservations', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  reservationController.delete
);

export const reservationRoutes = router;
