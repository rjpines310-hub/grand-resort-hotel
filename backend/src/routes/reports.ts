import { Router } from 'express';
import { query } from 'express-validator';
import { reportController } from '../controllers/reportController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/revenue',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('interval').optional().isIn(['day', 'week', 'month']),
    query('groupBy').optional().isIn(['source', 'roomType', 'paymentMethod']),
  ],
  validateRequest,
  reportController.getRevenueReport
);

router.get('/occupancy',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('groupBy').optional().isIn(['roomType', 'property']),
  ],
  validateRequest,
  reportController.getOccupancyReport
);

router.get('/reservations',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('groupBy').optional().isIn(['status', 'source', 'roomType']),
  ],
  validateRequest,
  reportController.getReservationReport
);

router.get('/cancellations',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getCancellationReport
);

router.get('/payments',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('groupBy').optional().isIn(['method', 'type', 'status']),
  ],
  validateRequest,
  reportController.getPaymentReport
);

router.get('/outstanding',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getOutstandingReport
);

router.get('/room-performance',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getRoomPerformanceReport
);

router.get('/booking-sources',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getBookingSourceReport
);

router.get('/guests',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getGuestReport
);

router.get('/housekeeping',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getHousekeepingReport
);

router.get('/maintenance',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getMaintenanceReport
);

router.get('/inventory',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
  ],
  validateRequest,
  reportController.getInventoryReport
);

router.get('/adr',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getADRReport
);

router.get('/revpar',
  authMiddleware,
  requirePermission('reports', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  reportController.getRevPARReport
);

export const reportRoutes = router;