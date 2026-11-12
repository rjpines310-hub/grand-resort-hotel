import { Router } from 'express';
import { query } from 'express-validator';
import { dashboardController } from '../controllers/dashboardController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.get('/overview',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  dashboardController.getOverview
);

router.get('/revenue',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('interval').optional().isIn(['day', 'week', 'month']),
  ],
  validateRequest,
  dashboardController.getRevenue
);

router.get('/occupancy',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  dashboardController.getOccupancy
);

router.get('/booking-sources',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
  ],
  validateRequest,
  dashboardController.getBookingSources
);

router.get('/arrivals',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  [
    query('date').optional().isISO8601(),
  ],
  validateRequest,
  dashboardController.getArrivals
);

router.get('/departures',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  [
    query('date').optional().isISO8601(),
  ],
  validateRequest,
  dashboardController.getDepartures
);

router.get('/in-house',
  authMiddleware,
  requirePermission('dashboard', 'VIEW'),
  dashboardController.getInHouse
);

export const dashboardRoutes = router;