import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const ratePlanController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, name, code, description, baseRate, weekendRate, minStay, maxStay, cancellationPolicy } = req.body;

    const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
    if (!roomType) {
      throw new AppError('Room type not found', 404);
    }

    const existing = await prisma.ratePlan.findFirst({ where: { roomTypeId, code } });
    if (existing) {
      throw new AppError('Rate plan code already exists for this room type', 409);
    }

    const ratePlan = await prisma.ratePlan.create({
      data: { roomTypeId, name, code, description, baseRate, weekendRate, minStay: minStay || 1, maxStay, cancellationPolicy },
    });

    res.status(201).json({ ratePlan });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId } = req.query;

    const where: any = {};
    if (roomTypeId) where.roomTypeId = roomTypeId;
    else if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      const roomTypes = await prisma.roomType.findMany({ where: { propertyId: { in: userProperties.map(p => p.id) } }, select: { id: true } });
      where.roomTypeId = { in: roomTypes.map(rt => rt.id) };
    }

    const ratePlans = await prisma.ratePlan.findMany({
      where,
      include: { roomType: { select: { name: true } }, seasonalRates: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ ratePlans });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const ratePlan = await prisma.ratePlan.findUnique({
      where: { id },
      include: { roomType: true, seasonalRates: { orderBy: { startDate: 'asc' } } },
    });

    if (!ratePlan) {
      throw new AppError('Rate plan not found', 404);
    }

    res.json({ ratePlan });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, code, description, baseRate, weekendRate, minStay, maxStay, cancellationPolicy, isActive } = req.body;

    const ratePlan = await prisma.ratePlan.findUnique({ where: { id } });
    if (!ratePlan) {
      throw new AppError('Rate plan not found', 404);
    }

    if (code && code !== ratePlan.code) {
      const existing = await prisma.ratePlan.findFirst({ where: { roomTypeId: ratePlan.roomTypeId, code } });
      if (existing) {
        throw new AppError('Rate plan code already exists', 409);
      }
    }

    const updated = await prisma.ratePlan.update({
      where: { id },
      data: { name, code, description, baseRate, weekendRate, minStay, maxStay, cancellationPolicy, isActive },
    });

    res.json({ ratePlan: updated });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const ratePlan = await prisma.ratePlan.findUnique({ where: { id } });
    if (!ratePlan) {
      throw new AppError('Rate plan not found', 404);
    }

    await prisma.ratePlan.delete({ where: { id } });

    res.json({ message: 'Rate plan deleted' });
  },
};