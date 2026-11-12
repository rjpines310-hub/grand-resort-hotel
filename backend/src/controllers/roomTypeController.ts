import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty } from '../services/socket';
import { io } from '../index';

export const roomTypeController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { propertyId, name, code, description, capacityAdults, capacityChildren, maxOccupancy, bedConfiguration, sizeSqm, baseRate, weekendRate, holidayRate, peakSeasonRate, amenities, images, sortOrder } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const existing = await prisma.roomType.findFirst({ where: { propertyId, code } });
    if (existing) {
      throw new AppError('Room type code already exists for this property', 409);
    }

    const roomType = await prisma.roomType.create({
      data: {
        propertyId,
        name,
        code,
        description,
        capacityAdults,
        capacityChildren: capacityChildren || 0,
        maxOccupancy,
        bedConfiguration,
        sizeSqm,
        baseRate,
        weekendRate,
        holidayRate,
        peakSeasonRate,
        amenities: amenities || [],
        images: images || [],
        sortOrder: sortOrder || 0,
      },
    });

    emitToProperty(io, propertyId, 'roomType:created', roomType);

    res.status(201).json({ roomType });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, propertyId, isActive } = req.query;

    const where: any = {};

    if (propertyId) {
      where.propertyId = propertyId;
    } else if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    if (isActive !== undefined) where.isActive = isActive === 'true';

    const [roomTypes, total] = await Promise.all([
      prisma.roomType.findMany({
        where,
        include: {
          property: { select: { id: true, name: true } },
          _count: { select: { rooms: true } },
        },
        orderBy: { sortOrder: 'asc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.roomType.count({ where }),
    ]);

    res.json({
      roomTypes,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const roomType = await prisma.roomType.findUnique({
      where: { id },
      include: {
        property: true,
        rooms: { include: { building: true, floor: true } },
        ratePlans: true,
        seasonalRates: { orderBy: { startDate: 'asc' } },
        promotions: true,
      },
    });

    if (!roomType) {
      throw new AppError('Room type not found', 404);
    }

    res.json({ roomType });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, code, description, capacityAdults, capacityChildren, maxOccupancy, bedConfiguration, sizeSqm, baseRate, weekendRate, holidayRate, peakSeasonRate, amenities, images, isActive, sortOrder } = req.body;

    const roomType = await prisma.roomType.findUnique({ where: { id } });
    if (!roomType) {
      throw new AppError('Room type not found', 404);
    }

    if (code && code !== roomType.code) {
      const existing = await prisma.roomType.findFirst({ where: { propertyId: roomType.propertyId, code } });
      if (existing) {
        throw new AppError('Room type code already exists', 409);
      }
    }

    const updateData: any = {};
    if (name) updateData.name = name;
    if (code) updateData.code = code;
    if (description !== undefined) updateData.description = description;
    if (capacityAdults) updateData.capacityAdults = capacityAdults;
    if (capacityChildren !== undefined) updateData.capacityChildren = capacityChildren;
    if (maxOccupancy) updateData.maxOccupancy = maxOccupancy;
    if (bedConfiguration !== undefined) updateData.bedConfiguration = bedConfiguration;
    if (sizeSqm !== undefined) updateData.sizeSqm = sizeSqm;
    if (baseRate !== undefined) updateData.baseRate = baseRate;
    if (weekendRate !== undefined) updateData.weekendRate = weekendRate;
    if (holidayRate !== undefined) updateData.holidayRate = holidayRate;
    if (peakSeasonRate !== undefined) updateData.peakSeasonRate = peakSeasonRate;
    if (amenities) updateData.amenities = amenities;
    if (images) updateData.images = images;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (sortOrder !== undefined) updateData.sortOrder = sortOrder;

    const updated = await prisma.roomType.update({
      where: { id },
      data: updateData,
    });

    emitToProperty(io, roomType.propertyId, 'roomType:updated', updated);

    res.json({ roomType: updated });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const roomType = await prisma.roomType.findUnique({ where: { id } });
    if (!roomType) {
      throw new AppError('Room type not found', 404);
    }

    const roomsCount = await prisma.room.count({ where: { roomTypeId: id } });
    if (roomsCount > 0) {
      throw new AppError('Cannot delete room type with existing rooms', 400);
    }

    await prisma.roomType.delete({ where: { id } });

    emitToProperty(io, roomType.propertyId, 'roomType:deleted', { id });

    res.json({ message: 'Room type deleted' });
  },
};