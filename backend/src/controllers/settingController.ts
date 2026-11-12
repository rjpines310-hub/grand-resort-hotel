import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { resolvePropertyId, SETTING_DEFAULTS } from '../services/property';

export const settingController = {
  async list(req: AuthenticatedRequest, res: Response) {
    const { propertyId } = req.query;

    let where: any = {};
    if (propertyId) {
      where.propertyId = propertyId;
    } else if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const settings = await prisma.hotelSetting.findMany({ where, orderBy: { key: 'asc' } });

    res.json({ settings });
  },

  async get(req: AuthenticatedRequest, res: Response) {
    const { key } = req.params;
    const { propertyId } = req.query;

    const where: any = { key };
    if (propertyId) where.propertyId = propertyId;
    else if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const setting = await prisma.hotelSetting.findFirst({ where });
    if (!setting) {
      throw new AppError('Setting not found', 404);
    }

    res.json({ setting });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { key } = req.params;
    const { value, description, isPublic, propertyId } = req.body;

    const targetPropertyId = await resolvePropertyId(propertyId);

    if (key in SETTING_DEFAULTS) {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0 || (key.endsWith('_rate') || key.endsWith('_percent')) && n > 100) {
        throw new AppError(`${key.replace(/_/g, ' ')} must be a number between 0 and 100`, 400);
      }
    }

    const setting = await prisma.hotelSetting.upsert({
      where: { propertyId_key: { propertyId: targetPropertyId, key } },
      update: { value: String(value), description, isPublic },
      create: { propertyId: targetPropertyId, key, value: String(value), description, isPublic: isPublic || false },
    });

    res.json({ setting });
  },

  /** Saves several settings at once: `{ settings: { key: value } }`. */
  async bulkUpdate(req: AuthenticatedRequest, res: Response) {
    const propertyId = await resolvePropertyId(req.body.propertyId);
    const entries = Object.entries(req.body.settings || {}) as Array<[string, unknown]>;
    if (entries.length === 0) throw new AppError('Nothing to save', 400);

    const PUBLIC_KEYS = new Set(['hotel_name', 'hotel_tagline', 'check_in_time', 'check_out_time', 'cancellation_policy', 'children_policy', 'pet_policy', 'payment_methods', 'currency']);
    for (const [key, value] of entries) {
      if (!/^[a-z0-9_]{2,60}$/.test(key)) throw new AppError(`Invalid setting key: ${key}`, 400);
      if (key in SETTING_DEFAULTS) {
        const n = Number(value);
        if (!Number.isFinite(n) || n < 0 || n > 100) throw new AppError(`${key.replace(/_/g, ' ')} must be a number between 0 and 100`, 400);
      }
    }

    await prisma.$transaction(entries.map(([key, value]) => prisma.hotelSetting.upsert({
      where: { propertyId_key: { propertyId, key } },
      update: { value: String(value ?? '') },
      create: { propertyId, key, value: String(value ?? ''), isPublic: PUBLIC_KEYS.has(key) },
    })));

    const settings = await prisma.hotelSetting.findMany({ where: { propertyId }, orderBy: { key: 'asc' } });
    res.json({ settings });
  },

  async getPublicSettings(req: Request, res: Response) {
    const { propertyId } = req.params;

    const settings = await prisma.hotelSetting.findMany({
      where: { propertyId, isPublic: true },
    });

    res.json({ settings: settings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {}) });
  },
};