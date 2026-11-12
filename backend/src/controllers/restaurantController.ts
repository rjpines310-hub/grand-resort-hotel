import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty, emitToUser } from '../services/socket';
import { io } from '../index';
import { generateReference, getNumericSettings, round2 } from '../services/property';
import { recalcFolio } from '../services/folio';
import { Prisma } from '@prisma/client';

const ORDER_FLOW: Record<string, string[]> = {
  PENDING: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  READY_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

/**
 * Re-totals an order from its non-cancelled lines and moves any difference onto
 * the guest's folio when the order was charged to a room.
 */
async function retotalOrder(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.restaurantOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const subtotal = round2(order.items.filter(i => i.status !== 'CANCELLED').reduce((s, i) => s + Number(i.total), 0));
  const taxRate = Number(order.subtotal) > 0 ? Number(order.taxes) / Number(order.subtotal) : 0;
  const taxes = round2(subtotal * taxRate);
  const total = round2(subtotal + taxes - Number(order.discount));
  const delta = round2(total - Number(order.total));
  if (delta === 0) return;

  await tx.restaurantOrder.update({ where: { id: orderId }, data: { subtotal, taxes, total } });
  if (order.reservationId) {
    const reservation = await tx.reservation.findUniqueOrThrow({ where: { id: order.reservationId } });
    if (reservation.status !== 'CHECKED_IN') {
      throw new AppError('This order is on a folio that is already closed, so it can no longer be changed', 409);
    }
    await tx.reservation.update({ where: { id: reservation.id }, data: { total: { increment: delta } } });
    await recalcFolio(tx, reservation.id);
  }
}

export const restaurantController = {
  async createCategory(req: AuthenticatedRequest, res: Response) {
    const { propertyId, name, description, image, sortOrder } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const category = await prisma.restaurantCategory.create({
      data: { propertyId, name, description, image, sortOrder: sortOrder || 0 },
    });

    res.status(201).json({ category });
  },

  async listCategories(req: AuthenticatedRequest, res: Response) {
    const { propertyId } = req.query;

    const categories = await prisma.restaurantCategory.findMany({
      where: { propertyId: propertyId as string },
      include: { _count: { select: { items: true } } },
      orderBy: { sortOrder: 'asc' },
    });

    res.json({ categories });
  },

  async updateCategory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, description, image, isActive, sortOrder } = req.body;

    const category = await prisma.restaurantCategory.findUnique({ where: { id } });
    if (!category) {
      throw new AppError('Category not found', 404);
    }

    const updated = await prisma.restaurantCategory.update({
      where: { id },
      data: { name, description, image, isActive, sortOrder },
    });

    res.json({ category: updated });
  },

  async deleteCategory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const category = await prisma.restaurantCategory.findUnique({ where: { id } });
    if (!category) {
      throw new AppError('Category not found', 404);
    }

    const itemsCount = await prisma.restaurantItem.count({ where: { categoryId: id } });
    if (itemsCount > 0) {
      throw new AppError('Cannot delete category with existing items', 400);
    }

    await prisma.restaurantCategory.delete({ where: { id } });

    res.json({ message: 'Category deleted' });
  },

  async createItem(req: AuthenticatedRequest, res: Response) {
    const { propertyId, categoryId, name, description, price, image, isAvailable, isVegetarian, isVegan, isGlutenFree, allergens, calories, prepTimeMins } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const category = await prisma.restaurantCategory.findUnique({ where: { id: categoryId } });
    if (!category || category.propertyId !== propertyId) {
      throw new AppError('Category not found', 404);
    }

    const item = await prisma.restaurantItem.create({
      data: {
        propertyId,
        categoryId,
        name,
        description,
        price,
        image,
        isAvailable: isAvailable !== false,
        isVegetarian: isVegetarian || false,
        isVegan: isVegan || false,
        isGlutenFree: isGlutenFree || false,
        allergens: allergens || [],
        calories,
        prepTimeMins,
      },
    });

    res.status(201).json({ item });
  },

  async listItems(req: AuthenticatedRequest, res: Response) {
    const { propertyId, categoryId, isAvailable } = req.query;

    const where: any = { propertyId: propertyId as string };
    if (categoryId) where.categoryId = categoryId;
    if (isAvailable !== undefined) where.isAvailable = isAvailable === 'true';

    const items = await prisma.restaurantItem.findMany({
      where,
      include: { category: { select: { id: true, name: true } } },
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    });

    res.json({ items });
  },

  async updateItem(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, description, price, image, isAvailable, isVegetarian, isVegan, isGlutenFree, allergens, calories, prepTimeMins } = req.body;

    const item = await prisma.restaurantItem.findUnique({ where: { id } });
    if (!item) {
      throw new AppError('Item not found', 404);
    }

    const updated = await prisma.restaurantItem.update({
      where: { id },
      data: { name, description, price, image, isAvailable, isVegetarian, isVegan, isGlutenFree, allergens, calories, prepTimeMins },
    });

    res.json({ item: updated });
  },

  async deleteItem(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const item = await prisma.restaurantItem.findUnique({ where: { id } });
    if (!item) {
      throw new AppError('Item not found', 404);
    }

    const sold = await prisma.orderItem.count({ where: { itemId: id } });
    if (sold > 0) {
      await prisma.restaurantItem.update({ where: { id }, data: { isAvailable: false } });
      return res.json({ message: `${item.name} has order history, so it was taken off the menu instead of deleted`, deactivated: true });
    }

    await prisma.restaurantItem.delete({ where: { id } });

    res.json({ message: 'Item deleted' });
  },

  async createOrder(req: AuthenticatedRequest, res: Response) {
    const { propertyId, reservationId, guestId, tableNumber, roomNumber, type, items, notes } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    if (type === 'ROOM_SERVICE' && !reservationId) {
      throw new AppError('Room service must be charged to an in-house reservation', 400);
    }

    let subtotal = 0;
    const orderItems: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] = [];

    for (const item of items) {
      const menuItem = await prisma.restaurantItem.findUnique({ where: { id: item.itemId } });
      if (!menuItem || menuItem.propertyId !== propertyId) {
        throw new AppError(`Menu item ${item.itemId} not found`, 404);
      }
      if (!menuItem.isAvailable) {
        throw new AppError(`${menuItem.name} is not available right now`, 409);
      }
      const itemTotal = round2(Number(menuItem.price) * item.quantity);
      subtotal = round2(subtotal + itemTotal);
      orderItems.push({
        itemId: item.itemId,
        quantity: item.quantity,
        unitPrice: menuItem.price,
        total: itemTotal,
        specialRequests: item.specialRequests,
      });
    }

    const rates = await getNumericSettings(propertyId);
    const taxes = round2(subtotal * (rates.vat_rate + rates.service_charge_rate) / 100);
    const total = round2(subtotal + taxes);

    const order = await prisma.$transaction(async tx => {
      let folioGuestId = guestId;
      let folioRoom = roomNumber;
      if (reservationId) {
        const reservation = await tx.reservation.findUnique({
          where: { id: reservationId },
          include: { roomAssignments: { where: { checkedOutAt: null }, include: { room: { select: { number: true } } } } },
        });
        if (!reservation || reservation.propertyId !== propertyId) throw new AppError('Reservation not found', 404);
        if (reservation.status !== 'CHECKED_IN') throw new AppError('Only in-house guests can charge to their room', 409);
        folioGuestId = guestId ?? reservation.guestId ?? undefined;
        folioRoom = roomNumber ?? reservation.roomAssignments[0]?.room.number;
        await tx.reservation.update({ where: { id: reservationId }, data: { total: { increment: total } } });
      }

      const created = await tx.restaurantOrder.create({
        data: {
          reference: generateReference('ORD'),
          propertyId,
          reservationId,
          guestId: folioGuestId,
          tableNumber,
          roomNumber: folioRoom,
          type,
          subtotal,
          taxes,
          discount: 0,
          total,
          currency: property.currency || 'PHP',
          notes,
          items: { create: orderItems },
        },
        include: { items: { include: { item: true } }, reservation: true, guest: true },
      });
      if (reservationId) await recalcFolio(tx, reservationId);
      return created;
    });

    if (order.guestId) {
      emitToUser(io, order.guestId, 'restaurant:order-created', order);
    }
    emitToProperty(io, propertyId, 'restaurant:order-created', order);

    res.status(201).json({ order });
  },

  async listOrders(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, propertyId, status, type, reservationId } = req.query;

    const where: any = { propertyId: propertyId as string };
    if (status) where.status = status;
    if (type) where.type = type;
    if (reservationId) where.reservationId = reservationId;

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const [orders, total] = await Promise.all([
      prisma.restaurantOrder.findMany({
        where,
        include: {
          reservation: { select: { reference: true, guest: { select: { firstName: true, lastName: true } } } },
          guest: { select: { firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.restaurantOrder.count({ where }),
    ]);

    res.json({
      orders,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getOrder(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const order = await prisma.restaurantOrder.findUnique({
      where: { id },
      include: {
        property: true,
        reservation: { include: { guest: true } },
        guest: true,
        items: { include: { item: true } },
        payments: true,
      },
    });

    if (!order) {
      throw new AppError('Order not found', 404);
    }

    res.json({ order });
  },

  async updateOrder(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, notes } = req.body;

    const order = await prisma.restaurantOrder.findUnique({
      where: { id },
      include: { property: true, guest: true, reservation: true },
    });
    if (!order) {
      throw new AppError('Order not found', 404);
    }

    const updateData: any = { notes };
    if (status && status !== order.status) {
      if (!ORDER_FLOW[order.status]?.includes(status)) {
        throw new AppError(`An order that is ${order.status.toLowerCase().replace(/_/g, ' ')} cannot move to ${status.toLowerCase().replace(/_/g, ' ')}`, 409);
      }
      updateData.status = status;
      if (status === 'PREPARING' && !order.preparedAt) updateData.preparedAt = new Date();
      if (status === 'DELIVERED' && !order.deliveredAt) updateData.deliveredAt = new Date();
    }

    const updated = await prisma.$transaction(async tx => {
      if (updateData.status === 'CANCELLED') {
        await tx.orderItem.updateMany({ where: { orderId: id }, data: { status: 'CANCELLED' } });
        await retotalOrder(tx, id);
      }
      return tx.restaurantOrder.update({
        where: { id },
        data: updateData,
        include: { items: { include: { item: true } } },
      });
    });

    if (order.guestId) {
      emitToUser(io, order.guestId, 'restaurant:order-updated', updated);
    }
    emitToProperty(io, order.propertyId, 'restaurant:order-updated', updated);

    res.json({ order: updated });
  },

  async updateOrderItemStatus(req: AuthenticatedRequest, res: Response) {
    const { id, itemId } = req.params;
    const { status } = req.body;

    const orderItem = await prisma.orderItem.findFirst({
      where: { id: itemId, orderId: id },
      include: { order: { include: { property: true, guest: true } } },
    });
    if (!orderItem) {
      throw new AppError('Order item not found', 404);
    }

    if (['DELIVERED', 'CANCELLED'].includes(orderItem.order.status)) {
      throw new AppError('This order is already closed', 409);
    }

    const updated = await prisma.$transaction(async tx => {
      const line = await tx.orderItem.update({ where: { id: itemId }, data: { status } });
      if (status === 'CANCELLED' || orderItem.status === 'CANCELLED') await retotalOrder(tx, id);

      const allItems = await tx.orderItem.findMany({ where: { orderId: id } });
      const live = allItems.filter(i => i.status !== 'CANCELLED');
      if (live.length === 0) {
        await tx.restaurantOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
      } else if (live.every(i => i.status === 'DELIVERED')) {
        await tx.restaurantOrder.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
      } else if (live.some(i => i.status === 'PREPARING')) {
        await tx.restaurantOrder.update({ where: { id }, data: { status: 'PREPARING', preparedAt: orderItem.order.preparedAt ?? new Date() } });
      }
      return line;
    });

    if (orderItem.order.guestId) {
      emitToUser(io, orderItem.order.guestId, 'restaurant:order-item-updated', { orderId: id, item: updated });
    }
    emitToProperty(io, orderItem.order.propertyId, 'restaurant:order-item-updated', { orderId: id, item: updated });

    res.json({ item: updated });
  },
};