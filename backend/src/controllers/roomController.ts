import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty } from '../services/socket';
import { io } from '../index';
import { resolvePropertyId, toDateOnly, todayDateOnly } from '../services/property';
import { ACTIVE_RESERVATION_STATUSES, syncRoomStatus } from '../services/inventory';

/** Statuses staff may set by hand. OCCUPIED and RESERVED are driven by reservations. */
const MANUAL_STATUSES = ['AVAILABLE', 'CLEANING', 'INSPECTED', 'MAINTENANCE', 'OUT_OF_ORDER'];

export const roomController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, number, name, buildingId, floorId, capacity, amenities, images, notes } = req.body;
    const propertyId = await resolvePropertyId(req.body.propertyId);

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
    if (!roomType) {
      throw new AppError('Room type not found', 404);
    }

    if (roomType.propertyId !== propertyId) {
      throw new AppError('Room type does not belong to this property', 400);
    }

    const existing = await prisma.room.findFirst({ where: { propertyId, number } });
    if (existing) {
      throw new AppError('Room number already exists', 409);
    }

    const room = await prisma.room.create({
      data: {
        propertyId,
        roomTypeId,
        buildingId,
        floorId,
        number,
        name,
        capacity: capacity || roomType.maxOccupancy,
        amenities: amenities || [],
        images: images || [],
        notes,
        status: 'AVAILABLE',
      },
      include: {
        roomType: true,
        building: true,
        floor: true,
      },
    });

    emitToProperty(io, propertyId, 'room:created', room);

    res.status(201).json({ room });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, propertyId, roomTypeId, status, search } = req.query;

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

    if (roomTypeId) where.roomTypeId = roomTypeId;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { number: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [rooms, total] = await Promise.all([
      prisma.room.findMany({
        where,
        include: {
          roomType: { select: { id: true, name: true, code: true } },
          building: { select: { id: true, name: true } },
          floor: { select: { id: true, number: true, name: true } },
          _count: { select: { assignments: true } },
        },
        orderBy: [{ building: { name: 'asc' } }, { floor: { number: 'asc' } }, { number: 'asc' }],
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.room.count({ where }),
    ]);

    res.json({
      rooms,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getInventory(req: AuthenticatedRequest, res: Response) {
    const { propertyId, startDate, endDate } = req.query;
    const start = new Date(startDate as string);
    const end = new Date(endDate as string);

    const roomTypes = await prisma.roomType.findMany({
      where: { propertyId: propertyId as string, isActive: true },
      include: {
        rooms: {
          where: { isActive: true },
          include: {
            assignments: {
              where: {
                reservation: {
                  status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] },
                  checkInDate: { lt: end },
                  checkOutDate: { gt: start },
                },
              },
              include: { reservation: { select: { id: true, reference: true, status: true, guest: { select: { firstName: true, lastName: true } } } } },
            },
            inventoryBlocks: {
              where: { startDate: { lt: end }, endDate: { gt: start } },
            },
          },
        },
      },
    });

    const inventory = roomTypes.map(rt => ({
      roomType: { id: rt.id, name: rt.name, code: rt.code, baseRate: rt.baseRate },
      totalRooms: rt.rooms.length,
      availableRooms: rt.rooms.filter(r => 
        r.assignments.length === 0 && r.inventoryBlocks.length === 0 && 
        ['AVAILABLE', 'INSPECTED'].includes(r.status)
      ).length,
      occupiedRooms: rt.rooms.filter(r => r.assignments.some(a => a.reservation.status === 'CHECKED_IN')).length,
      reservedRooms: rt.rooms.filter(r => r.assignments.some(a => a.reservation.status === 'CONFIRMED' || a.reservation.status === 'PENDING_PAYMENT')).length,
      cleaningRooms: rt.rooms.filter(r => r.status === 'CLEANING').length,
      inspectedRooms: rt.rooms.filter(r => r.status === 'INSPECTED').length,
      maintenanceRooms: rt.rooms.filter(r => r.status === 'MAINTENANCE').length,
      outOfOrderRooms: rt.rooms.filter(r => r.status === 'OUT_OF_ORDER').length,
      rooms: rt.rooms.map(r => ({
        id: r.id,
        number: r.number,
        status: r.status,
        assignments: r.assignments.map(a => ({
          id: a.id,
          reservationId: a.reservation.id,
          reference: a.reservation.reference,
          status: a.reservation.status,
          guestName: a.reservation.guest ? `${a.reservation.guest.firstName} ${a.reservation.guest.lastName}` : 'Unknown',
        })),
        blocks: r.inventoryBlocks.map(b => ({ id: b.id, startDate: b.startDate, endDate: b.endDate, reason: b.reason })),
      })),
    }));

    res.json({ inventory, period: { startDate: start, endDate: end } });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const room = await prisma.room.findUnique({
      where: { id },
      include: {
        roomType: true,
        building: true,
        floor: true,
        assignments: {
          include: { reservation: { include: { guest: true } } },
          orderBy: { assignedAt: 'desc' },
        },
        housekeepingTasks: { orderBy: { createdAt: 'desc' }, take: 10 },
        maintenanceTasks: { orderBy: { createdAt: 'desc' }, take: 10 },
        inventoryBlocks: { orderBy: { startDate: 'asc' } },
      },
    });

    if (!room) {
      throw new AppError('Room not found', 404);
    }

    res.json({ room });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { roomTypeId, number, name, buildingId, floorId, capacity, status, amenities, images, notes, isActive } = req.body;

    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) {
      throw new AppError('Room not found', 404);
    }

    if (number && number !== room.number) {
      const existing = await prisma.room.findFirst({ where: { propertyId: room.propertyId, number } });
      if (existing) {
        throw new AppError('Room number already exists', 409);
      }
    }

    if ((roomTypeId && roomTypeId !== room.roomTypeId) || isActive === false) {
      const upcoming = await prisma.roomAssignment.count({
        where: { roomId: id, checkedOutAt: null, reservation: { status: { in: [...ACTIVE_RESERVATION_STATUSES] } } },
      });
      if (upcoming > 0) {
        throw new AppError(`Room has ${upcoming} active or upcoming booking(s). Move them to another room first.`, 409);
      }
    }
    if (status && status !== room.status) {
      throw new AppError('Use the room status action to change status', 400);
    }

    const updateData: any = {};
    if (roomTypeId) updateData.roomTypeId = roomTypeId;
    if (number) updateData.number = number;
    if (name !== undefined) updateData.name = name;
    if (buildingId !== undefined) updateData.buildingId = buildingId;
    if (floorId !== undefined) updateData.floorId = floorId;
    if (capacity) updateData.capacity = capacity;
    if (amenities) updateData.amenities = amenities;
    if (images) updateData.images = images;
    if (notes !== undefined) updateData.notes = notes;
    if (isActive !== undefined) updateData.isActive = isActive;

    const updated = await prisma.room.update({
      where: { id },
      data: updateData,
      include: { roomType: true, building: true, floor: true },
    });

    emitToProperty(io, room.propertyId, 'room:updated', updated);

    res.json({ room: updated });
  },

  async updateStatus(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status } = req.body;

    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) {
      throw new AppError('Room not found', 404);
    }
    if (!MANUAL_STATUSES.includes(status)) {
      throw new AppError(`${status} is set automatically by check-in and reservations`, 400);
    }
    if (room.status === 'OCCUPIED') {
      throw new AppError('A guest is checked into this room. Check them out or move them first.', 409);
    }

    await prisma.room.update({ where: { id }, data: { status } });
    if (status === 'AVAILABLE' || status === 'INSPECTED') await syncRoomStatus(prisma, id);
    if (status === 'CLEANING') {
      const open = await prisma.housekeepingTask.count({ where: { roomId: id, status: { not: 'READY' } } });
      if (open === 0) await prisma.housekeepingTask.create({ data: { roomId: id, status: 'DIRTY', priority: 0, notes: 'Marked dirty by front desk' } });
    }
    const updated = await prisma.room.findUnique({ where: { id }, include: { roomType: true } });

    emitToProperty(io, room.propertyId, 'room:status-changed', { roomId: id, status, room: updated });

    res.json({ room: updated });
  },

  async blockInventory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { startDate, endDate, reason, type } = req.body;

    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) {
      throw new AppError('Room not found', 404);
    }

    const start = toDateOnly(startDate);
    const end = toDateOnly(endDate);

    if (start >= end) {
      throw new AppError('End date must be after start date', 400);
    }

    const booked = await prisma.roomAssignment.findFirst({
      where: {
        roomId: id, checkedOutAt: null,
        reservation: { status: { in: [...ACTIVE_RESERVATION_STATUSES] }, checkInDate: { lt: end }, checkOutDate: { gt: start } },
      },
      include: { reservation: { select: { reference: true } } },
    });
    if (booked) {
      throw new AppError(`Reservation ${booked.reservation.reference} is assigned to this room for those dates. Move it first.`, 409);
    }

    const conflict = await prisma.inventoryBlock.findFirst({
      where: {
        roomId: id,
        startDate: { lt: end },
        endDate: { gt: start },
      },
    });

    if (conflict) {
      throw new AppError('Room already blocked for this period', 409);
    }

    const block = await prisma.inventoryBlock.create({
      data: {
        roomId: id,
        startDate: start,
        endDate: end,
        reason,
        type,
        createdBy: req.user!.id,
      },
    });

    const today = todayDateOnly();
    if (['MAINTENANCE', 'OUT_OF_ORDER'].includes(type) && start <= today && end > today && room.status !== 'OCCUPIED') {
      await prisma.room.update({
        where: { id },
        data: { status: type === 'MAINTENANCE' ? 'MAINTENANCE' : 'OUT_OF_ORDER' },
      });
    }

    emitToProperty(io, room.propertyId, 'room:blocked', { roomId: id, block });

    res.status(201).json({ block });
  },

  async unblockInventory(req: AuthenticatedRequest, res: Response) {
    const { id, blockId } = req.params;

    const block = await prisma.inventoryBlock.findUnique({ where: { id: blockId } });
    if (!block || block.roomId !== id) {
      throw new AppError('Inventory block not found', 404);
    }

    const room = await prisma.room.findUnique({ where: { id } });

    await prisma.inventoryBlock.delete({ where: { id: blockId } });

    const today = todayDateOnly();
    const remainingBlocks = await prisma.inventoryBlock.count({ where: { roomId: id, startDate: { lte: today }, endDate: { gt: today } } });
    const openRepairs = await prisma.maintenanceTask.count({ where: { roomId: id, status: { in: ['IN_PROGRESS', 'PENDING_PARTS'] } } });
    if (remainingBlocks === 0 && openRepairs === 0 && (room?.status === 'MAINTENANCE' || room?.status === 'OUT_OF_ORDER')) {
      // Back into service via housekeeping.
      await prisma.room.update({ where: { id }, data: { status: 'CLEANING' } });
      await prisma.housekeepingTask.create({ data: { roomId: id, status: 'DIRTY', priority: 1, notes: 'Returned to service' } });
    }

    emitToProperty(io, room!.propertyId, 'room:unblocked', { roomId: id, blockId });

    res.json({ message: 'Inventory block removed' });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const room = await prisma.room.findUnique({ where: { id } });
    if (!room) {
      throw new AppError('Room not found', 404);
    }

    const activeAssignments = await prisma.roomAssignment.count({
      where: {
        roomId: id,
        reservation: { status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] } },
      },
    });

    if (activeAssignments > 0) {
      throw new AppError('Cannot delete room with active reservations', 400);
    }

    const history = await prisma.roomAssignment.count({ where: { roomId: id } });
    if (history > 0) {
      await prisma.room.update({ where: { id }, data: { isActive: false } });
      emitToProperty(io, room.propertyId, 'room:updated', { id });
      return res.json({ message: `Room ${room.number} has stay history, so it was deactivated instead of deleted`, deactivated: true });
    }

    await prisma.room.delete({ where: { id } });

    emitToProperty(io, room.propertyId, 'room:deleted', { id });

    res.json({ message: 'Room deleted' });
  },
};