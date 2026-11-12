import { Router } from 'express';
import { body } from 'express-validator';
import { authController } from '../controllers/authController';
import { authMiddleware } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/register',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }),
    body('firstName').trim().notEmpty(),
    body('lastName').trim().notEmpty(),
    body('phone').optional({ values: 'falsy' }).isMobilePhone('any'),
  ],
  validateRequest,
  authController.register
);

router.post('/login',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty(),
  ],
  validateRequest,
  authController.login
);

router.post('/logout', authController.logout);

router.post('/refresh', authController.refreshToken);

router.post('/forgot-password',
  [body('email').isEmail().normalizeEmail()],
  validateRequest,
  authController.forgotPassword
);

router.post('/reset-password',
  [
    body('token').notEmpty(),
    body('password').isLength({ min: 8 }),
  ],
  validateRequest,
  authController.resetPassword
);

router.get('/registration-status', authController.registrationStatus);

router.get('/me', authMiddleware, authController.me);

router.put('/me',
  authMiddleware,
  [
    body('firstName').optional().trim().notEmpty(),
    body('lastName').optional().trim().notEmpty(),
    body('phone').optional({ values: 'falsy' }).isMobilePhone('any'),
  ],
  validateRequest,
  authController.updateProfile
);

router.put('/change-password',
  authMiddleware,
  [
    body('currentPassword').notEmpty(),
    body('newPassword').isLength({ min: 8 }),
  ],
  validateRequest,
  authController.changePassword
);

export const authRoutes = router;