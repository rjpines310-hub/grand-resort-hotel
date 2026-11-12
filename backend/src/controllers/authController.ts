import { Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/prisma';
import { config } from '../config';
import { AuthenticatedRequest, loadRolePermissions } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sendEmail } from '../services/email';

const generateTokens = (userId: string, email: string, role: string) => {
  const accessToken = jwt.sign(
    { userId, email, role, type: 'access' },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn } as jwt.SignOptions
  );

  const refreshToken = jwt.sign(
    { userId, type: 'refresh' },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpiresIn } as jwt.SignOptions
  );

  return { accessToken, refreshToken };
};

const setTokenCookies = (res: Response, accessToken: string, refreshToken: string) => {
  const isProduction = config.env === 'production';

  res.cookie('accessToken', accessToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    domain: isProduction ? config.cookie.domain : undefined,
  });

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    domain: isProduction ? config.cookie.domain : undefined,
  });
};

const clearTokenCookies = (res: Response) => {
  const isProduction = config.env === 'production';

  res.clearCookie('accessToken', {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    domain: isProduction ? config.cookie.domain : undefined,
  });

  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    domain: isProduction ? config.cookie.domain : undefined,
  });
};

export const authController = {
  async register(req: AuthenticatedRequest, res: Response) {
    const { email, password, firstName, lastName, phone } = req.body;

    // Staff accounts are provisioned by administrators (Users screen).
    // Self-registration is only open to bootstrap the very first administrator.
    const userCount = await prisma.user.count();
    if (userCount > 0) {
      throw new AppError('Self-registration is disabled. Ask an administrator to create your staff account.', 403);
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new AppError('Email already registered', 409);
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName,
        lastName,
        phone,
        role: 'SUPER_ADMIN',
        emailVerified: true,
      },
    });

    const { accessToken, refreshToken } = generateTokens(user.id, user.email, user.role);
    setTokenCookies(res, accessToken, refreshToken);

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'REGISTER',
        resource: 'USER',
        resourceId: user.id,
        newData: { email, firstName, lastName },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        permissions: await loadRolePermissions(user.role),
      },
    });
  },

  async registrationStatus(_req: AuthenticatedRequest, res: Response) {
    const userCount = await prisma.user.count();
    res.json({ open: userCount === 0 });
  },

  async me(req: AuthenticatedRequest, res: Response) {
    res.json({ user: req.user });
  },

  async login(req: AuthenticatedRequest, res: Response) {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.isActive) {
      throw new AppError('Invalid email or password', 401);
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      throw new AppError('Invalid email or password', 401);
    }

    const { accessToken, refreshToken } = generateTokens(user.id, user.email, user.role);
    setTokenCookies(res, accessToken, refreshToken);

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN',
        resource: 'USER',
        resourceId: user.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        avatar: user.avatar,
        role: user.role,
        permissions: await loadRolePermissions(user.role),
      },
    });
  },

  async logout(req: AuthenticatedRequest, res: Response) {
    if (req.user) {
      await prisma.auditLog.create({
        data: {
          userId: req.user.id,
          action: 'LOGOUT',
          resource: 'USER',
          resourceId: req.user.id,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
        },
      });
    }

    clearTokenCookies(res);
    res.json({ message: 'Logged out successfully' });
  },

  async refreshToken(req: AuthenticatedRequest, res: Response) {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      throw new AppError('Refresh token required', 401);
    }

    try {
      const decoded = jwt.verify(refreshToken, config.jwt.refreshSecret) as {
        userId: string;
        type: string;
      };

      if (decoded.type !== 'refresh') {
        throw new AppError('Invalid token type', 401);
      }

      const user = await prisma.user.findUnique({ where: { id: decoded.userId } });

      if (!user || !user.isActive) {
        throw new AppError('User not found or inactive', 401);
      }

      const tokens = generateTokens(user.id, user.email, user.role);
      setTokenCookies(res, tokens.accessToken, tokens.refreshToken);

      res.json({ message: 'Token refreshed' });
    } catch (error) {
      clearTokenCookies(res);
      if (error instanceof AppError) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError('Refresh token expired', 401);
      }
      throw new AppError('Invalid refresh token', 401);
    }
  },

  async forgotPassword(req: AuthenticatedRequest, res: Response) {
    const { email } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      const resetToken = jwt.sign(
        // `pwv` ties the token to the current password hash so it becomes invalid once used.
        { userId: user.id, type: 'password_reset', pwv: user.passwordHash.slice(-12) },
        config.jwt.secret,
        { expiresIn: '1h' }
      );

      await sendEmail({
        to: user.email,
        subject: 'Password Reset Request',
        template: 'password-reset',
        data: { resetToken, firstName: user.firstName },
      });
    }

    res.json({ message: 'If the email exists, a reset link has been sent' });
  },

  async resetPassword(req: AuthenticatedRequest, res: Response) {
    const { token, password } = req.body;

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as {
        userId: string;
        type: string;
        pwv?: string;
      };

      if (decoded.type !== 'password_reset') {
        throw new AppError('Invalid token', 400);
      }

      const target = await prisma.user.findUnique({ where: { id: decoded.userId } });
      if (!target || !target.isActive || decoded.pwv !== target.passwordHash.slice(-12)) {
        throw new AppError('This reset link is invalid or has already been used', 400);
      }

      const passwordHash = await bcrypt.hash(password, 12);

      await prisma.user.update({
        where: { id: decoded.userId },
        data: { passwordHash },
      });

      clearTokenCookies(res);
      res.json({ message: 'Password reset successful' });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError('Reset token expired', 400);
      }
      throw new AppError('Invalid reset token', 400);
    }
  },

  async updateProfile(req: AuthenticatedRequest, res: Response) {
    const { firstName, lastName, phone } = req.body;

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: { firstName, lastName, phone },
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        role: user.role,
      },
    });
  },

  async changePassword(req: AuthenticatedRequest, res: Response) {
    const { currentPassword, newPassword } = req.body;

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      throw new AppError('User not found', 404);
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new AppError('Current password is incorrect', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    clearTokenCookies(res);
    res.json({ message: 'Password changed successfully. Please log in again.' });
  },
};