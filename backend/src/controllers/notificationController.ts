import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sendEmail } from '../services/email';
import { resolvePropertyId } from '../services/property';
import { emitToUser } from '../services/socket';
import { io } from '../index';

export const notificationController = {
  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status, type } = req.query;

    const where: any = { userId: req.user!.id };
    if (status) where.status = status;
    if (type) where.type = type;

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.notification.count({ where }),
    ]);

    res.json({
      notifications,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getUnreadCount(req: AuthenticatedRequest, res: Response) {
    const count = await prisma.notification.count({
      where: { userId: req.user!.id, status: { in: ['PENDING', 'SENT'] } },
    });

    res.json({ count });
  },

  async create(req: AuthenticatedRequest, res: Response) {
    const { userId, guestId, type, title, message, data } = req.body;

    if (!userId && !guestId) {
      throw new AppError('Either userId or guestId is required', 400);
    }

    const notification = await prisma.notification.create({
      data: { userId, guestId, type, title, message, data, status: 'PENDING' },
    });

    if (type === 'EMAIL' && (userId || guestId)) {
      const recipient = userId
        ? await prisma.user.findUnique({ where: { id: userId } })
        : await prisma.guest.findUnique({ where: { id: guestId } });

      if (recipient?.email) {
        await sendEmail({ to: recipient.email, subject: title, html: message });
        await prisma.notification.update({ where: { id: notification.id }, data: { status: 'SENT', sentAt: new Date() } });
      }
    } else if (type === 'IN_APP' && userId) {
      emitToUser(io, userId, 'notification:new', notification);
      await prisma.notification.update({ where: { id: notification.id }, data: { status: 'SENT', sentAt: new Date() } });
    }

    res.status(201).json({ notification });
  },

  async markAsRead(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.userId !== req.user!.id) {
      throw new AppError('Notification not found', 404);
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { status: 'READ', readAt: new Date() },
    });

    res.json({ notification: updated });
  },

  async markAllAsRead(req: AuthenticatedRequest, res: Response) {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, status: { in: ['PENDING', 'SENT'] } },
      data: { status: 'READ', readAt: new Date() },
    });

    res.json({ message: 'All notifications marked as read' });
  },

  async listTemplates(req: AuthenticatedRequest, res: Response) {
    const templates = await prisma.hotelSetting.findMany({
      where: { key: { startsWith: 'notification_template_' } },
    });

    res.json({ templates });
  },

  async createTemplate(req: AuthenticatedRequest, res: Response) {
    const { name, type, subject, content, variables } = req.body;

    const key = `notification_template_${name.toLowerCase().replace(/\s+/g, '_')}`;
    const existing = await prisma.hotelSetting.findFirst({ where: { key } });
    if (existing) {
      throw new AppError('Template with this name already exists', 409);
    }

    await prisma.hotelSetting.create({
      data: {
        propertyId: await resolvePropertyId(),
        key,
        value: JSON.stringify({ name, type, subject, content, variables }),
        isPublic: false,
      },
    });

    res.status(201).json({ message: 'Template created' });
  },

  async updateTemplate(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { subject, content, variables } = req.body;

    const template = await prisma.hotelSetting.findUnique({ where: { id } });
    if (!template || !template.key.startsWith('notification_template_')) {
      throw new AppError('Template not found', 404);
    }

    const data = JSON.parse(template.value);
    if (subject) data.subject = subject;
    if (content) data.content = content;
    if (variables) data.variables = variables;

    const updated = await prisma.hotelSetting.update({
      where: { id },
      data: { value: JSON.stringify(data) },
    });

    res.json({ template: updated });
  },

  async deleteTemplate(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const template = await prisma.hotelSetting.findUnique({ where: { id } });
    if (!template || !template.key.startsWith('notification_template_')) {
      throw new AppError('Template not found', 404);
    }

    await prisma.hotelSetting.delete({ where: { id } });

    res.json({ message: 'Template deleted' });
  },
};