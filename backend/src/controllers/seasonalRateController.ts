import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { toDateOnly } from '../services/property';

export const seasonalRateController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, ratePlanId, name, startDate, endDate, rate, minStay, maxStay } = req.body;

    if (!roomTypeId && !ratePlanId) {
      throw new AppError('Either roomTypeId or ratePlanId is required', 400);
    }

    if (roomTypeId) {
      const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
      if (!roomType) {
        throw new AppError('Room type not found', 404);
      }
    }

    if (ratePlanId) {
      const ratePlan = await prisma.ratePlan.findUnique({ where: { id: ratePlanId } });
      if (!ratePlan) {
        throw new AppError('Rate plan not found', 404);
      }
    }

    const start = toDateOnly(startDate);
    const end = toDateOnly(endDate);

    if (start >= end) {
      throw new AppError('End date must be after start date', 400);
    }

    const seasonalRate = await prisma.seasonalRate.create({
      data: { roomTypeId, ratePlanId, name, startDate: start, endDate: end, rate, minStay: minStay || 1, maxStay },
    });

    res.status(201).json({ seasonalRate });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, ratePlanId, isActive } = req.query;

    const where: any = {};
    if (roomTypeId) where.roomTypeId = roomTypeId;
    if (ratePlanId) where.ratePlanId = ratePlanId;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      const roomTypes = await prisma.roomType.findMany({ where: { propertyId: { in: userProperties.map(p => p.id) } }, select: { id: true } });
      where.roomTypeId = { in: roomTypes.map(rt => rt.id) };
    }

    const seasonalRates = await prisma.seasonalRate.findMany({
      where,
      include: { roomType: { select: { name: true } }, ratePlan: { select: { name: true } } },
      orderBy: { startDate: 'asc' },
    });

    res.json({ seasonalRates });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const seasonalRate = await prisma.seasonalRate.findUnique({
      where: { id },
      include: { roomType: true, ratePlan: true },
    });

    if (!seasonalRate) {
      throw new AppError('Seasonal rate not found', 404);
    }

    res.json({ seasonalRate });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, startDate, endDate, rate, minStay, maxStay, isActive } = req.body;

    const seasonalRate = await prisma.seasonalRate.findUnique({ where: { id } });
    if (!seasonalRate) {
      throw new AppError('Seasonal rate not found', 404);
    }

    const updateData: any = {};
    if (name) updateData.name = name;
    if (startDate) updateData.startDate = toDateOnly(startDate);
    if (endDate) updateData.endDate = toDateOnly(endDate);
    if (rate !== undefined) updateData.rate = rate;
    if (minStay !== undefined) updateData.minStay = minStay;
    if (maxStay !== undefined) updateData.maxStay = maxStay;
    if (isActive !== undefined) updateData.isActive = isActive;

    if ((updateData.startDate ?? seasonalRate.startDate) >= (updateData.endDate ?? seasonalRate.endDate)) {
      throw new AppError('End date must be after start date', 400);
    }

    const updated = await prisma.seasonalRate.update({
      where: { id },
      data: updateData,
    });

    res.json({ seasonalRate: updated });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const seasonalRate = await prisma.seasonalRate.findUnique({ where: { id } });
    if (!seasonalRate) {
      throw new AppError('Seasonal rate not found', 404);
    }

    await prisma.seasonalRate.delete({ where: { id } });

    res.json({ message: 'Seasonal rate deleted' });
  },
};