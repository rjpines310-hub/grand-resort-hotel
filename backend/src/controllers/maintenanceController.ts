import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getPrimaryProperty } from '../services/property';

const propertyOf = async (room?: { propertyId: string } | null) => room?.propertyId ?? (await getPrimaryProperty()).id;
import { emitToProperty, emitToUser } from '../services/socket';
import { io } from '../index';

export const maintenanceController = {
  async listTasks(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status, priority, roomId, assignedToId, category } = req.query;

    const where: any = {};
    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.room = { propertyId: { in: userProperties.map(p => p.id) } };
    }

    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (roomId) where.roomId = roomId;
    if (assignedToId) where.assignedToId = assignedToId;
    if (category) where.category = category;

    const [tasks, total] = await Promise.all([
      prisma.maintenanceTask.findMany({
        where,
        include: {
          room: { include: { roomType: true, building: true, floor: true } },
          assignedTo: { select: { id: true, firstName: true, lastName: true } },
          reportedBy: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: [
          { priority: 'desc' },
          { createdAt: 'asc' },
        ],
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.maintenanceTask.count({ where }),
    ]);

    res.json({
      tasks,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const task = await prisma.maintenanceTask.findUnique({
      where: { id },
      include: {
        room: { include: { roomType: true, building: true, floor: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        reportedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (!task) {
      throw new AppError('Task not found', 404);
    }

    res.json({ task });
  },

  async createTask(req: AuthenticatedRequest, res: Response) {
    const { roomId, title, description, category, priority, assignedToId, estimatedCost, images, notes } = req.body;

    if (roomId) {
      const room = await prisma.room.findUnique({ where: { id: roomId } });
      if (!room) {
        throw new AppError('Room not found', 404);
      }
    }

    const task = await prisma.maintenanceTask.create({
      data: {
        roomId,
        title,
        description,
        category,
        priority: priority || 'MEDIUM',
        assignedToId,
        reportedById: req.user!.id,
        estimatedCost,
        images: images || [],
        notes,
        status: assignedToId ? 'ASSIGNED' : 'OPEN',
      },
      include: {
        room: { include: { roomType: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        reportedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (roomId && assignedToId) {
      emitToUser(io, assignedToId, 'maintenance:task-assigned', task);
    }

    if (roomId) {
      emitToProperty(io, task.room!.propertyId, 'maintenance:task-created', task);
    }

    res.status(201).json({ task });
  },

  async updateTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, assignedToId, priority, estimatedCost, actualCost, images, notes } = req.body;

    const task = await prisma.maintenanceTask.findUnique({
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
      if (assignedToId && task.status === 'OPEN') updateData.status = 'ASSIGNED';
    }
    if (priority) updateData.priority = priority;
    if (estimatedCost !== undefined) updateData.estimatedCost = estimatedCost;
    if (actualCost !== undefined) updateData.actualCost = actualCost;
    if (images) updateData.images = images;
    if (notes !== undefined) updateData.notes = notes;

    if (status === 'IN_PROGRESS' && !task.startedAt) updateData.startedAt = new Date();
    if (status === 'COMPLETED' && !task.completedAt) updateData.completedAt = new Date();

    const updated = await prisma.maintenanceTask.update({
      where: { id },
      data: updateData,
      include: {
        room: { include: { roomType: true } },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        reportedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    emitToProperty(io, await propertyOf(task.room), 'maintenance:task-updated', { id });

    res.json({ task: updated });
  },

  async startTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const task = await prisma.maintenanceTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') {
      throw new AppError('Cannot start completed or cancelled task', 400);
    }

    const updated = await prisma.maintenanceTask.update({
      where: { id },
      data: { status: 'IN_PROGRESS', startedAt: new Date() },
      include: { room: { include: { roomType: true } } },
    });

    // Take the room out of sale while it's being repaired — unless a guest is in it.
    if (task.room && !['OCCUPIED', 'OUT_OF_ORDER'].includes(task.room.status)) {
      await prisma.room.update({ where: { id: task.room.id }, data: { status: 'MAINTENANCE' } });
    }

    emitToProperty(io, await propertyOf(task.room), 'maintenance:task-started', { id });

    res.json({ task: updated });
  },

  async completeTask(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { actualCost, notes } = req.body;

    const task = await prisma.maintenanceTask.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!task) {
      throw new AppError('Task not found', 404);
    }

    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') {
      throw new AppError(`Task is already ${task.status.toLowerCase()}`, 400);
    }

    const updated = await prisma.maintenanceTask.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        actualCost: actualCost || task.actualCost,
        notes: notes || task.notes,
      },
      include: { room: { include: { roomType: true } } },
    });

    if (task.roomId) {
      const hasOtherMaintenance = await prisma.maintenanceTask.findFirst({
        where: { roomId: task.roomId, status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS'] }, id: { not: id } },
      });

      // After repairs the room goes through housekeeping before it's sold again.
      if (!hasOtherMaintenance && task.room && ['MAINTENANCE', 'OUT_OF_ORDER'].includes(task.room.status)) {
        await prisma.room.update({ where: { id: task.roomId }, data: { status: 'CLEANING' } });
        await prisma.housekeepingTask.create({
          data: { roomId: task.roomId, status: 'DIRTY', priority: 1, notes: `Post-maintenance clean: ${task.title}` },
        });
      }
    }

    emitToProperty(io, await propertyOf(task.room), 'maintenance:task-completed', { id });

    res.json({ task: updated });
  },

  async getCategories(req: AuthenticatedRequest, res: Response) {
    const categories = [
      'PLUMBING',
      'ELECTRICAL',
      'HVAC',
      'CARPENTRY',
      'PAINTING',
      'APPLIANCE',
      'FURNITURE',
      'FLOORING',
      'WINDOWS_DOORS',
      'SAFETY_SECURITY',
      'POOL_SPA',
      'KITCHEN_EQUIPMENT',
      'LAUNDRY',
      'GENERAL',
    ];

    res.json({ categories });
  },
};