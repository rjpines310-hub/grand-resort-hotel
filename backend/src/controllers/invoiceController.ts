import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty } from '../services/socket';
import { io } from '../index';
import PDFDocument from 'pdfkit';

import { generateReference as makeReference, round2 } from '../services/property';

const generateReference = () => makeReference('INV');

export const invoiceController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { reservationId, type, items } = req.body;

    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { property: true, guest: true },
    });
    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('Add at least one line item', 400);
    }

    let subtotal = 0;
    let totalTaxes = 0;
    const invoiceItems: Array<{ description: string; quantity: number; unitPrice: number; total: number; taxRate: number; taxAmount: number }> = [];

    for (const item of items) {
      const itemTotal = round2(Number(item.unitPrice) * Number(item.quantity));
      const taxAmount = round2(itemTotal * Number(item.taxRate || 0) / 100);
      subtotal += itemTotal;
      totalTaxes += taxAmount;
      invoiceItems.push({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: itemTotal,
        taxRate: item.taxRate || 0,
        taxAmount,
      });
    }

    subtotal = round2(subtotal);
    totalTaxes = round2(totalTaxes);
    const total = round2(subtotal + totalTaxes);

    const invoice = await prisma.invoice.create({
      data: {
        reference: generateReference(),
        reservationId,
        type,
        subtotal,
        taxes: totalTaxes,
        fees: 0,
        discount: 0,
        total,
        currency: reservation.currency,
        status: 'DRAFT',
        items: { create: invoiceItems },
      },
      include: { items: true, reservation: { include: { property: true, guest: true } } },
    });

    res.status(201).json({ invoice });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, reservationId, status } = req.query;

    const where: any = {};
    if (reservationId) where.reservationId = reservationId;
    if (status) where.status = status;

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.reservation = { propertyId: { in: userProperties.map(p => p.id) } };
    }

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: { reservation: { select: { reference: true, guest: { select: { firstName: true, lastName: true } } } } },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.invoice.count({ where }),
    ]);

    res.json({
      invoices,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        reservation: { include: { property: true, guest: true } },
        items: true,
      },
    });

    if (!invoice) {
      throw new AppError('Invoice not found', 404);
    }

    res.json({ invoice });
  },

  async issue(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { reservation: { include: { property: true, guest: true } } },
    });
    if (!invoice) {
      throw new AppError('Invoice not found', 404);
    }

    if (invoice.status !== 'DRAFT') {
      throw new AppError('Only draft invoices can be issued', 400);
    }

    const updated = await prisma.invoice.update({
      where: { id },
      data: { status: 'ISSUED', issuedAt: new Date(), dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
    });

    emitToProperty(io, invoice.reservation.propertyId, 'invoice:issued', updated);

    res.json({ invoice: updated });
  },

  async void(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { reason } = req.body;

    const invoice = await prisma.invoice.findUnique({ where: { id } });
    if (!invoice) {
      throw new AppError('Invoice not found', 404);
    }

    if (invoice.status === 'PAID') {
      throw new AppError('Cannot void paid invoice', 400);
    }

    const updated = await prisma.invoice.update({
      where: { id },
      data: { status: 'VOID' },
    });

    res.json({ invoice: updated });
  },

  async generatePDF(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        reservation: { include: { property: true, guest: true } },
        items: true,
      },
    });

    if (!invoice) {
      throw new AppError('Invoice not found', 404);
    }

    const doc = new PDFDocument({ margin: 50 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoice.reference}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text(invoice.reservation.property.name, { align: 'center' });
    doc.fontSize(14).text(`Invoice: ${invoice.reference}`, { align: 'center' });
    doc.fontSize(10).text(`Type: ${invoice.type} | Date: ${new Date().toLocaleDateString()}`, { align: 'center' });
    doc.moveDown();

    doc.fontSize(12).text('Bill To:');
    doc.fontSize(10).text(`${invoice.reservation.guest?.firstName} ${invoice.reservation.guest?.lastName}`);
    doc.text(invoice.reservation.guest?.email || '');
    doc.text(invoice.reservation.guest?.phone || '');
    doc.moveDown();

    doc.fontSize(12).text('Stay Details:');
    doc.fontSize(10).text(`Reservation: ${invoice.reservation.reference}`);
    doc.text(`Check-in: ${invoice.reservation.checkInDate.toLocaleDateString()}`);
    doc.text(`Check-out: ${invoice.reservation.checkOutDate.toLocaleDateString()}`);
    doc.moveDown();

    const tableTop = doc.y;
    const col1 = 50;
    const col2 = 300;
    const col3 = 400;
    const col4 = 480;

    doc.fontSize(10).font('Helvetica-Bold');
    doc.text('Description', col1, tableTop);
    doc.text('Qty', col2, tableTop);
    doc.text('Unit Price', col3, tableTop);
    doc.text('Total', col4, tableTop);
    doc.moveTo(50, tableTop + 15).lineTo(550, tableTop + 15).stroke();

    let y = tableTop + 20;
    doc.font('Helvetica');
    for (const item of invoice.items) {
      doc.text(item.description, col1, y, { width: 240 });
      doc.text(item.quantity.toString(), col2, y);
      doc.text(`${invoice.currency} ${item.unitPrice}`, col3, y);
      doc.text(`${invoice.currency} ${item.total}`, col4, y);
      y += 20;
    }

    doc.moveTo(50, y).lineTo(550, y).stroke();
    y += 10;

    doc.fontSize(10).font('Helvetica-Bold');
    doc.text(`Subtotal:`, col2, y);
    doc.text(`${invoice.currency} ${invoice.subtotal}`, col4, y);
    y += 20;
    if (Number(invoice.discount) > 0) {
      doc.text(`Discount:`, col2, y);
      doc.text(`-${invoice.currency} ${invoice.discount}`, col4, y);
      y += 20;
    }
    if (Number(invoice.fees) > 0) {
      doc.text(`Service charge:`, col2, y);
      doc.text(`${invoice.currency} ${invoice.fees}`, col4, y);
      y += 20;
    }
    doc.text(`VAT:`, col2, y);
    doc.text(`${invoice.currency} ${invoice.taxes}`, col4, y);
    y += 20;
    doc.fontSize(12);
    doc.text(`Total:`, col2, y);
    doc.text(`${invoice.currency} ${invoice.total}`, col4, y);

    doc.end();
  },
};