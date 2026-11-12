import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { syncRoomStatus } from '../services/inventory';
import { emitToProperty, emitToUser } from '../services/socket';
import { io } from '../index';
import { startOfDay, endOfDay } from 'date-fns';

export const housekeepingController = {
  async listTasks(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status, roomId, assignedToId, date } = req.query;

    const where: any = {};
    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.room = { propertyId: { in: userProperties.map(p => p.id) } };
    }

    if (status) where.status = status;
    if (roomId) where.roomId = roomId;
    if (assignedToId) where.assignedToId = assignedToId;
    if (date) {
      const targetDate = new Date(date as string);
      where.createdAt = { gte: startOfDay(targetDate), lte: endOfDay(targetDate) };
    }

    const [tasks, total] = await Promise.all([
      prisma.housekeepingTask.findMany({
        where,
        include: {
          room: { include: { roomType: true, building: true, floor: true } },
          assignedTo: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.housekeepingTask.count({ where }),
    ]);

    res.json({
      tasks,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const task = await prisma.housekeepingTask.findUnique({
      where: { id },
      include: {
        room: { include: { roomType: true, building: true, floor: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    res.json({ task });
  },

  async createTask(req: AuthenticatedRequest, res: Response) {
    const { roomId, priority, assignedToId, checklist, notes } = req.body;

    const room = await prisma.room.findUnique({ where: { id: roomId } });
    if (!room) {
      throw new AppError('Room not found', 404);
    }

    const task = await prisma.housekeepingTask.create({
      data: {
        roomId,
        priority: priority || 0,
        assignedToId,
        assignedAt: assignedToId ? new Date() : null,
        checklist: checklist || {},
        notes,
        status: assignedToId ? 'ASSIGNED' : 'DIRTY',
      },
      include: {
        room: { include: { roomType: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (assignedToId) {
      emitToUser(io, assignedToId, 'housekeeping:task-assigned', task);
    }

    emitToProperty(io, room.propertyId, 'housekeeping:task-created', task);

    res.status(201).json({ task });
  },

  async updateTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, assignedToId, priority, checklist, inspectionPassed, inspectionNotes, notes } = req.body;

    const task = await prisma.housekeepingTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    const updateData: any = {};
    if (status) updateData.status = status;
    if (assignedToId !== undefined) {
      updateData.assignedToId = assignedToId;
      updateData.assignedAt = assignedToId ? new Date() : null;
      if (assignedToId && status === 'DIRTY') updateData.status = 'ASSIGNED';
    }
    if (priority !== undefined) updateData.priority = priority;
    if (checklist) updateData.checklist = checklist;
    if (inspectionPassed !== undefined) updateData.inspectionPassed = inspectionPassed;
    if (inspectionNotes) updateData.inspectionNotes = inspectionNotes;
    if (notes !== undefined) updateData.notes = notes;

    if (status === 'CLEANING' && !task.startedAt) updateData.startedAt = new Date();
    if (status === 'INSPECTION' && !task.inspectedAt) updateData.inspectedAt = new Date();
    if (status === 'READY' && !task.completedAt) updateData.completedAt = new Date();

    const updated = await prisma.housekeepingTask.update({
      where: { id },
      data: updateData,
      include: {
        room: { include: { roomType: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (updated.status === 'READY' && task.room.status !== 'OCCUPIED') {
      await prisma.room.update({
        where: { id: task.roomId },
        data: { status: 'INSPECTED' },
      });
    }

    emitToProperty(io, task.room.propertyId, 'housekeeping:task-updated', updated);

    res.json({ task: updated });
  },

  async startTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const task = await prisma.housekeepingTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    if (task.status !== 'DIRTY' && task.status !== 'ASSIGNED') {
      throw new AppError('Task cannot be started', 400);
    }

    const updated = await prisma.housekeepingTask.update({
      where: { id },
      data: { status: 'CLEANING', startedAt: new Date() },
      include: { room: { include: { roomType: true } } },
    });

    // Stay-over service happens while the guest is in-house: the room stays OCCUPIED.
    if (task.room.status !== 'OCCUPIED') {
      await prisma.room.update({ where: { id: task.roomId }, data: { status: 'CLEANING' } });
    }

    emitToProperty(io, task.room.propertyId, 'housekeeping:task-started', updated);

    res.json({ task: updated });
  },

  async completeTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const task = await prisma.housekeepingTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    if (task.status !== 'CLEANING') {
      throw new AppError('Task must be in cleaning status to complete', 400);
    }

    const updated = await prisma.housekeepingTask.update({
      where: { id },
      data: { status: 'INSPECTION', completedAt: new Date() },
      include: { room: { include: { roomType: true } } },
    });

    // The room stays CLEANING (or OCCUPIED for stay-overs) until a supervisor inspects it.

    emitToProperty(io, task.room.propertyId, 'housekeeping:task-completed', updated);

    res.json({ task: updated });
  },

  async inspectTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { passed, notes } = req.body;

    const task = await prisma.housekeepingTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    if (task.status !== 'INSPECTION') {
      throw new AppError('Task must be in inspection status', 400);
    }

    const updated = await prisma.housekeepingTask.update({
      where: { id },
      data: {
        status: passed ? 'READY' : 'CLEANING',
        inspectedAt: new Date(),
        inspectedBy: req.user!.id,
        inspectionPassed: passed,
        inspectionNotes: notes,
      },
      include: { room: { include: { roomType: true } } },
    });

    if (task.room.status !== 'OCCUPIED') {
      await prisma.room.update({ where: { id: task.roomId }, data: { status: passed ? 'INSPECTED' : 'CLEANING' } });
      if (passed) await syncRoomStatus(prisma, task.roomId); // ready room with an arrival today -> RESERVED
    }

    if (!passed && task.assignedToId) {
      emitToUser(io, task.assignedToId, 'housekeeping:task-failed-inspection', { id });
    }

    emitToProperty(io, task.room.propertyId, 'housekeeping:task-inspected', updated);

    res.json({ task: updated });
  },

  async getSchedule(req: AuthenticatedRequest, res: Response) {
    const { date, roomId } = req.query;
    const targetDate = date ? new Date(date as string) : new Date();
    targetDate.setHours(0, 0, 0, 0);
    const nextDay = new Date(targetDate);
    nextDay.setDate(nextDay.getDate() + 1);

    const where: any = {
      createdAt: { gte: targetDate, lt: nextDay },
    };

    if (roomId) where.roomId = roomId;
    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.room = { propertyId: { in: userProperties.map(p => p.id) } };
    }

    const tasks = await prisma.housekeepingTask.findMany({
      where,
      include: {
        room: { include: { roomType: true, building: true, floor: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    const byRoom = tasks.reduce((acc, task) => {
      const roomKey = task.room.id;
      if (!acc[roomKey]) {
        acc[roomKey] = { room: task.room, tasks: [] };
      }
      acc[roomKey].tasks.push(task);
      return acc;
    }, {} as Record<string, { room: any; tasks: any[] }>);

    res.json({ schedule: Object.values(byRoom), date: targetDate });
  },

  async listLostAndFound(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status } = req.query;

    const where: any = {};
    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      prisma.lostAndFound.findMany({
        where,
        include: { room: { select: { number: true } }, foundBy: { select: { firstName: true, lastName: true } } },
        orderBy: { foundDate: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.lostAndFound.count({ where }),
    ]);

    res.json({
      items,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async createLostAndFound(req: AuthenticatedRequest, res: Response) {
    const { propertyId, roomId, itemName, description, foundById } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const item = await prisma.lostAndFound.create({
      data: { propertyId, roomId, itemName, description, foundById, foundDate: new Date() },
      include: { room: { select: { number: true } }, foundBy: { select: { firstName: true, lastName: true } } },
    });

    res.status(201).json({ item });
  },

  async updateLostAndFound(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, returnedTo } = req.body;

    const item = await prisma.lostAndFound.findUnique({ where: { id } });
    if (!item) {
      throw new AppError('Item not found', 404);
    }

    const updateData: any = {};
    if (status) updateData.status = status;
    if (returnedTo) updateData.returnedTo = returnedTo;
    if (status === 'CLAIMED') updateData.returnedAt = new Date();

    const updated = await prisma.lostAndFound.update({
      where: { id },
      data: updateData,
      include: { room: { select: { number: true } }, foundBy: { select: { firstName: true, lastName: true } } },
    });

    res.json({ item: updated });
  },
};