import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty } from '../services/socket';
import { io } from '../index';

export const inventoryController = {
  async createCategory(req: AuthenticatedRequest, res: Response) {
    const { propertyId, name, description } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const category = await prisma.inventoryCategory.create({
      data: { propertyId, name, description },
    });

    res.status(201).json({ category });
  },

  async listCategories(req: AuthenticatedRequest, res: Response) {
    const { propertyId } = req.query;

    const categories = await prisma.inventoryCategory.findMany({
      where: { propertyId: propertyId as string },
      include: { _count: { select: { items: true } } },
      orderBy: { name: 'asc' },
    });

    res.json({ categories });
  },

  async updateCategory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, description } = req.body;

    const category = await prisma.inventoryCategory.findUnique({ where: { id } });
    if (!category) {
      throw new AppError('Category not found', 404);
    }

    const updated = await prisma.inventoryCategory.update({
      where: { id },
      data: { name, description },
    });

    res.json({ category: updated });
  },

  async deleteCategory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const category = await prisma.inventoryCategory.findUnique({ where: { id } });
    if (!category) {
      throw new AppError('Category not found', 404);
    }

    const itemsCount = await prisma.inventoryItem.count({ where: { categoryId: id } });
    if (itemsCount > 0) {
      throw new AppError('Cannot delete category with existing items', 400);
    }

    await prisma.inventoryCategory.delete({ where: { id } });

    res.json({ message: 'Category deleted' });
  },

  async createItem(req: AuthenticatedRequest, res: Response) {
    const { propertyId, categoryId, supplierId, name, sku, unit, costPrice, sellPrice, currentStock, minStock, maxStock, reorderPoint } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    if (sku) {
      const existing = await prisma.inventoryItem.findFirst({ where: { propertyId, sku } });
      if (existing) {
        throw new AppError('SKU already exists', 409);
      }
    }

    const item = await prisma.inventoryItem.create({
      data: {
        propertyId,
        categoryId,
        supplierId,
        name,
        sku,
        unit,
        costPrice,
        sellPrice,
        currentStock: currentStock || 0,
        minStock: minStock || 0,
        maxStock,
        reorderPoint: reorderPoint || 0,
      },
    });

    res.status(201).json({ item });
  },

  async listItems(req: AuthenticatedRequest, res: Response) {
    const { propertyId, categoryId, supplierId, lowStock } = req.query;

    const where: any = { propertyId: propertyId as string };
    if (categoryId) where.categoryId = categoryId;
    if (supplierId) where.supplierId = supplierId;
    if (lowStock === 'true') {
      where.currentStock = { lte: prisma.inventoryItem.fields.minStock };
    }

    const items = await prisma.inventoryItem.findMany({
      where,
      include: { category: { select: { name: true } }, supplier: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });

    res.json({ items });
  },

  async getItem(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const item = await prisma.inventoryItem.findUnique({
      where: { id },
      include: { category: true, supplier: true },
    });

    if (!item) {
      throw new AppError('Item not found', 404);
    }

    res.json({ item });
  },

  async updateItem(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, sku, unit, costPrice, sellPrice, minStock, maxStock, reorderPoint, isActive } = req.body;

    const item = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!item) {
      throw new AppError('Item not found', 404);
    }

    if (sku && sku !== item.sku) {
      const existing = await prisma.inventoryItem.findFirst({ where: { propertyId: item.propertyId, sku } });
      if (existing) {
        throw new AppError('SKU already exists', 409);
      }
    }

    const updated = await prisma.inventoryItem.update({
      where: { id },
      data: { name, sku, unit, costPrice, sellPrice, minStock, maxStock, reorderPoint, isActive },
    });

    res.json({ item: updated });
  },

  async adjustStock(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { quantity, type, unitCost, reference, notes } = req.body;

    const item = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!item) {
      throw new AppError('Item not found', 404);
    }

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < 0 || (qty === 0 && type !== 'ADJUSTMENT')) {
      throw new AppError('Quantity must be greater than zero', 400);
    }

    const movement = await prisma.$transaction(async (tx) => {
      // Re-read inside the transaction so concurrent adjustments can't lose updates.
      const current = await tx.inventoryItem.findUniqueOrThrow({ where: { id } });
      let newStock = Number(current.currentStock);
      if (type === 'IN') newStock += qty;
      else if (type === 'ADJUSTMENT') newStock = qty;
      else newStock -= qty;

      if (newStock < 0) {
        throw new AppError(`Only ${Number(current.currentStock)} ${current.unit} in stock`, 400);
      }

      const created = await tx.stockMovement.create({
        data: { itemId: id, type, quantity: qty, unitCost, reference, notes },
      });
      await tx.inventoryItem.update({ where: { id }, data: { currentStock: newStock } });
      return created;
    });

    const updatedItem = await prisma.inventoryItem.findUnique({ where: { id } });

    if (Number(updatedItem!.currentStock) <= Number(updatedItem!.minStock)) {
      emitToProperty(io, item.propertyId, 'inventory:low-stock', { item: updatedItem });
    }

    res.json({ movement, item: updatedItem });
  },

  async getMovements(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { limit = 50 } = req.query;

    const movements = await prisma.stockMovement.findMany({
      where: { itemId: id },
      orderBy: { createdAt: 'desc' },
      take: Number(limit),
    });

    res.json({ movements });
  },

  async createSupplier(req: AuthenticatedRequest, res: Response) {
    const { propertyId, name, contactPerson, email, phone, address, paymentTerms } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const supplier = await prisma.supplier.create({
      data: { propertyId, name, contactPerson, email, phone, address, paymentTerms },
    });

    res.status(201).json({ supplier });
  },

  async listSuppliers(req: AuthenticatedRequest, res: Response) {
    const { propertyId } = req.query;

    const suppliers = await prisma.supplier.findMany({
      where: { propertyId: propertyId as string },
      include: { _count: { select: { items: true, purchaseOrders: true } } },
      orderBy: { name: 'asc' },
    });

    res.json({ suppliers });
  },

  async updateSupplier(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, contactPerson, email, phone, address, paymentTerms, isActive } = req.body;

    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) {
      throw new AppError('Supplier not found', 404);
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: { name, contactPerson, email, phone, address, paymentTerms, isActive },
    });

    res.json({ supplier: updated });
  },

  async createPurchaseOrder(req: AuthenticatedRequest, res: Response) {
    const { propertyId, supplierId, items, expectedAt, notes } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier || supplier.propertyId !== propertyId) {
      throw new AppError('Supplier not found', 404);
    }

    let subtotal = 0;
    const poItems = [];

    for (const item of items) {
      const inventoryItem = await prisma.inventoryItem.findUnique({ where: { id: item.itemId } });
      if (!(Number(item.quantity) > 0) || Number(item.unitCost) < 0) {
        throw new AppError('Each line needs a quantity above zero and a valid unit cost', 400);
      }
      if (!inventoryItem || inventoryItem.propertyId !== propertyId) {
        throw new AppError(`Inventory item ${item.itemId} not found`, 404);
      }
      const total = Number(item.unitCost) * Number(item.quantity);
      subtotal += total;
      poItems.push({ itemId: item.itemId, quantity: item.quantity, unitCost: item.unitCost, total });
    }

    const po = await prisma.purchaseOrder.create({
      data: {
        reference: `PO-${Date.now().toString(36).toUpperCase()}`,
        propertyId,
        supplierId,
        subtotal,
        taxes: 0,
        total: subtotal,
        currency: property.currency || 'PHP',
        expectedAt: expectedAt ? new Date(expectedAt) : null,
        notes,
        items: { create: poItems },
      },
      include: { items: { include: { item: true } }, supplier: true },
    });

    res.status(201).json({ purchaseOrder: po });
  },

  async listPurchaseOrders(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, propertyId, status } = req.query;

    const where: any = { propertyId: propertyId as string };
    if (status) where.status = status;

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: { supplier: { select: { name: true } }, _count: { select: { items: true } }, items: { include: { item: { select: { name: true, unit: true } } } } },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json({
      purchaseOrders: orders,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async receivePurchaseOrder(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { items } = req.body;

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } } },
    });
    if (!po) {
      throw new AppError('Purchase order not found', 404);
    }
    if (['RECEIVED', 'CANCELLED'].includes(po.status)) {
      throw new AppError(`This purchase order is already ${po.status.toLowerCase()}`, 409);
    }

    await prisma.$transaction(async (tx) => {
      const received = new Map(po.items.map(i => [i.id, Number(i.receivedQty)]));
      for (const item of items) {
        const poItem = po.items.find(i => i.itemId === item.itemId);
        if (!poItem) {
          throw new AppError(`Item ${item.itemId} not in purchase order`, 400);
        }

        if (!(Number(item.receivedQty) > 0)) {
          throw new AppError(`Enter a received quantity above zero for ${poItem.item.name}`, 400);
        }
        const newReceived = (received.get(poItem.id) ?? 0) + Number(item.receivedQty);
        received.set(poItem.id, newReceived);
        if (newReceived > Number(poItem.quantity)) {
          throw new AppError(`Received quantity exceeds ordered quantity for ${poItem.item.name}`, 400);
        }

        await tx.purchaseOrderItem.update({
          where: { id: poItem.id },
          data: { receivedQty: newReceived },
        });

        await tx.inventoryItem.update({
          where: { id: item.itemId },
          data: { currentStock: { increment: Number(item.receivedQty) } },
        });

        await tx.stockMovement.create({
          data: {
            itemId: item.itemId,
            type: 'IN',
            quantity: Number(item.receivedQty),
            unitCost: poItem.unitCost,
            reference: po.reference,
            referenceId: po.id,
          },
        });
      }

      const allReceived = po.items.every(i => (received.get(i.id) ?? 0) >= Number(i.quantity));
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: allReceived ? 'RECEIVED' : 'PARTIAL', receivedAt: allReceived ? new Date() : null },
      });
    });

    const updated = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: { include: { item: true } } },
    });

    emitToProperty(io, po.propertyId, 'inventory:purchase-order-received', updated);

    res.json({ purchaseOrder: updated });
  },
};