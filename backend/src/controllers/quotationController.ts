import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sendEmail } from '../services/email';
import { emitToProperty } from '../services/socket';
import { io } from '../index';
import PDFDocument from 'pdfkit';
import {
  escapeHtml, generateReference as makeReference, getNumericSettings, nightsBetween, round2, toDateOnly,
} from '../services/property';
import { quoteStay } from '../services/pricing';
import { allocateRooms, syncRoomStatus } from '../services/inventory';
import { requiredDownPayment } from '../services/folio';

const generateReference = () => makeReference('QUO');

interface ItemInput { roomTypeId: string; quantity: number; nightlyRate?: number | string | null; discount?: number }

/**
 * Prices quotation lines server-side. Nights always come from the stay dates;
 * staff may override the nightly rate (negotiated/corporate) and add a discount,
 * otherwise the live rate engine is used. VAT and service charge follow settings.
 */
async function priceItems(propertyId: string, checkIn: Date, checkOut: Date, items: ItemInput[]) {
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new AppError('Check-out date must be after check-in date', 400);
  if (!Array.isArray(items) || items.length === 0) throw new AppError('Add at least one room line', 400);
  const { vat_rate, service_charge_rate } = await getNumericSettings(propertyId);

  const lines: Array<{ roomTypeId: string; quantity: number; nightlyRate: number; numberOfNights: number; subtotal: number; discount: number; taxes: number; fees: number; total: number }> = [];
  for (const item of items) {
    const quantity = Math.max(1, Number(item.quantity) || 1);
    const hasOverride = item.nightlyRate !== undefined && item.nightlyRate !== null && String(item.nightlyRate) !== '';
    const nightlyRate = hasOverride
      ? round2(Number(item.nightlyRate))
      : (await quoteStay({ roomTypeId: item.roomTypeId, checkIn, checkOut, quantity })).averageNightlyRate;
    if (!(nightlyRate >= 0)) throw new AppError('Nightly rate must be a positive amount', 400);
    const subtotal = round2(nightlyRate * quantity * nights);
    const discount = round2(Math.min(subtotal, Math.max(0, Number(item.discount) || 0)));
    const taxable = subtotal - discount;
    const taxes = round2(taxable * vat_rate / 100);
    const fees = round2(taxable * service_charge_rate / 100);
    lines.push({ roomTypeId: item.roomTypeId, quantity, nightlyRate, numberOfNights: nights, subtotal, discount, taxes, fees, total: round2(taxable + taxes + fees) });
  }

  const sum = (k: 'subtotal' | 'discount' | 'taxes' | 'fees' | 'total') => round2(lines.reduce((acc, l) => acc + l[k], 0));
  return {
    lines,
    totals: { subtotal: sum('subtotal'), discount: sum('discount'), taxes: sum('taxes'), fees: sum('fees'), total: sum('total') },
    rooms: lines.reduce((acc, l) => acc + l.quantity, 0),
  };
}

export const quotationController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const {
      inquiryId,
      checkInDate,
      checkOutDate,
      adults,
      children,
      rooms,
      items,
      validUntil,
      notes,
      terms,
    } = req.body;

    const inquiry = await prisma.inquiry.findUnique({
      where: { id: inquiryId },
      include: { property: true, guest: true },
    });

    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    const checkIn = toDateOnly(checkInDate ?? inquiry.checkInDate);
    const checkOut = toDateOnly(checkOutDate ?? inquiry.checkOutDate);
    const settings = await getNumericSettings(inquiry.propertyId);
    const validUntilDate = validUntil ? new Date(validUntil) : new Date(Date.now() + settings.quotation_validity_days * 86_400_000);
    if (validUntilDate <= new Date()) throw new AppError('Valid until date must be in the future', 400);
    if (['ACCEPTED', 'CANCELLED'].includes(inquiry.status)) throw new AppError(`This inquiry is already ${inquiry.status.toLowerCase()}`, 400);

    const priced = await priceItems(inquiry.propertyId, checkIn, checkOut, items);

    const quotation = await prisma.$transaction(async tx => {
      const created = await tx.quotation.create({
        data: {
          reference: generateReference(),
          inquiryId,
          guestId: inquiry.guestId,
          propertyId: inquiry.propertyId,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults: adults ?? inquiry.adults,
          children: children ?? inquiry.children,
          rooms: priced.rooms,
          ...priced.totals,
          currency: inquiry.property.currency || 'PHP',
          validUntil: validUntilDate,
          notes,
          terms,
          assignedToId: req.user!.id,
          status: 'DRAFT',
          items: { create: priced.lines },
        },
        include: { items: { include: { roomType: true } }, property: true, guest: true, inquiry: true },
      });
      if (inquiry.status === 'NEW') {
        await tx.inquiry.update({
          where: { id: inquiryId },
          data: { status: 'IN_PROGRESS', respondedAt: inquiry.respondedAt ?? new Date(), assignedToId: inquiry.assignedToId ?? req.user!.id },
        });
      }
      return created;
    });

    res.status(201).json({ quotation });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status, search } = req.query;

    const where: any = {};

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    if (status) where.status = status;
    if (search) {
      where.OR = [
        { reference: { contains: search, mode: 'insensitive' } },
        { guest: { firstName: { contains: search, mode: 'insensitive' } } },
        { guest: { lastName: { contains: search, mode: 'insensitive' } } },
        { guest: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [quotations, total] = await Promise.all([
      prisma.quotation.findMany({
        where,
        include: {
          property: { select: { id: true, name: true } },
          guest: { select: { id: true, firstName: true, lastName: true, email: true } },
          inquiry: { select: { id: true, reference: true } },
          assignedTo: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.quotation.count({ where }),
    ]);

    res.json({
      quotations,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  },

  async getStats(req: AuthenticatedRequest, res: Response) {
    const where: any = {};

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const [total, byStatus, totalValue, expiringSoon] = await Promise.all([
      prisma.quotation.count({ where }),
      prisma.quotation.groupBy({ by: ['status'], where, _count: true }),
      prisma.quotation.aggregate({ where, _sum: { total: true } }),
      prisma.quotation.count({
        where: {
          ...where,
          status: { in: ['SENT', 'VIEWED'] },
          validUntil: { lte: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    res.json({
      total,
      byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
      totalValue: totalValue._sum.total || 0,
      expiringSoon,
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: {
        property: true,
        guest: true,
        inquiry: true,
        assignedTo: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: { include: { roomType: true } },
        revisions: {
          include: { items: { include: { roomType: true } } },
          orderBy: { version: 'desc' },
        },
        internalNotes: {
          include: { user: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    res.json({ quotation });
  },

  async getByReference(req: AuthenticatedRequest, res: Response) {
    const { reference } = req.params;

    const quotation = await prisma.quotation.findUnique({
      where: { reference },
      include: {
        property: { select: { id: true, name: true, email: true, phone: true, address: true, city: true, currency: true } },
        guest: { select: { firstName: true, lastName: true } },
        inquiry: { select: { reference: true, specialRequests: true } },
        items: { include: { roomType: { select: { id: true, name: true, description: true, images: true, amenities: true, baseRate: true } } } },
      },
    });

    if (!quotation || quotation.status === 'DRAFT') {
      throw new AppError('Quotation not found', 404);
    }

    if (['SENT', 'VIEWED'].includes(quotation.status) && quotation.validUntil < new Date()) {
      await prisma.quotation.update({ where: { id: quotation.id }, data: { status: 'EXPIRED' } });
      quotation.status = 'EXPIRED';
    }

    if (quotation.status === 'SENT' && !quotation.viewedAt) {
      await prisma.quotation.update({
        where: { id: quotation.id },
        data: { viewedAt: new Date(), status: 'VIEWED' },
      });
      quotation.status = 'VIEWED';
      quotation.viewedAt = new Date();
    }

    res.json({ quotation });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, validUntil, notes, terms } = req.body;

    const quotation = await prisma.quotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    if (['ACCEPTED', 'REVISED'].includes(quotation.status)) {
      throw new AppError(`An ${quotation.status.toLowerCase()} quotation cannot be edited`, 400);
    }
    const updateData: any = {};
    if (status && status !== quotation.status) {
      if (status !== 'EXPIRED') throw new AppError('Use send / revise / accept / decline to change a quotation status', 400);
      updateData.status = status;
    }
    if (validUntil) {
      const v = new Date(validUntil);
      if (v <= new Date()) throw new AppError('Valid until date must be in the future', 400);
      updateData.validUntil = v;
      if (quotation.status === 'EXPIRED') updateData.status = quotation.sentAt ? 'SENT' : 'DRAFT';
    }
    if (notes !== undefined) updateData.notes = notes;
    if (terms !== undefined) updateData.terms = terms;

    const updated = await prisma.quotation.update({
      where: { id },
      data: updateData,
      include: {
        items: { include: { roomType: true } },
        property: true,
        guest: true,
      },
    });

    emitToProperty(io, quotation.propertyId, 'quotation:updated', updated);

    res.json({ quotation: updated });
  },

  async send(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: {
        property: true,
        guest: true,
        inquiry: true,
        items: { include: { roomType: true } },
      },
    });

    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    if (quotation.status !== 'DRAFT') {
      throw new AppError('Only draft quotations can be sent', 400);
    }
    if (quotation.validUntil <= new Date()) {
      throw new AppError('This quotation has expired. Update the validity date before sending.', 400);
    }

    const updated = await prisma.$transaction(async tx => {
      const q = await tx.quotation.update({ where: { id }, data: { status: 'SENT', sentAt: new Date() } });
      await tx.inquiry.update({ where: { id: quotation.inquiryId }, data: { status: 'QUOTED' } });
      return q;
    });

    await sendEmail({
      to: quotation.guest?.email ?? quotation.inquiry.guestEmail,
      subject: `Quotation ${quotation.reference} from ${quotation.property.name}`,
      template: 'quotation-sent',
      data: {
        guestName: quotation.guest ? `${quotation.guest.firstName} ${quotation.guest.lastName}` : quotation.inquiry.guestName,
        propertyName: quotation.property.name,
        reference: quotation.reference,
        checkInDate: quotation.checkInDate.toLocaleDateString(),
        checkOutDate: quotation.checkOutDate.toLocaleDateString(),
        total: quotation.total.toString(),
        currency: quotation.currency,
        validUntil: quotation.validUntil.toLocaleDateString(),
      },
    });

    emitToProperty(io, quotation.propertyId, 'quotation:sent', { id });

    res.json({ quotation: updated });
  },

  async revise(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { items, validUntil, notes } = req.body;

    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    if (!['DRAFT', 'SENT', 'VIEWED', 'DECLINED', 'EXPIRED'].includes(quotation.status)) {
      throw new AppError('This quotation can no longer be revised', 400);
    }

    const priced = await priceItems(quotation.propertyId, quotation.checkInDate, quotation.checkOutDate, items);
    const settings = await getNumericSettings(quotation.propertyId);

    const revised = await prisma.quotation.create({
      data: {
        reference: generateReference(),
        inquiryId: quotation.inquiryId,
        guestId: quotation.guestId,
        propertyId: quotation.propertyId,
        checkInDate: quotation.checkInDate,
        checkOutDate: quotation.checkOutDate,
        adults: quotation.adults,
        children: quotation.children,
        rooms: priced.rooms,
        ...priced.totals,
        currency: quotation.currency,
        validUntil: validUntil ? new Date(validUntil) : new Date(Date.now() + settings.quotation_validity_days * 86_400_000),
        notes: notes ?? quotation.notes,
        terms: quotation.terms,
        assignedToId: req.user!.id,
        status: 'DRAFT',
        parentQuotationId: quotation.id,
        version: quotation.version + 1,
        items: { create: priced.lines },
      },
      include: {
        items: { include: { roomType: true } },
        property: true,
        guest: true,
      },
    });

    await prisma.quotation.update({
      where: { id: quotation.id },
      data: { status: 'REVISED' },
    });

    res.status(201).json({ quotation: revised });
  },

  /**
   * Guest (or staff on the guest's behalf) accepts a quotation. Rooms for every
   * quoted line are allocated atomically; if inventory is gone the acceptance fails
   * with 409 so staff can revise. The reservation starts as PENDING_PAYMENT and is
   * confirmed automatically once the down payment is received.
   */
  async accept(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: { property: true, guest: true, items: { include: { roomType: true } }, inquiry: true },
    });
    if (!quotation) throw new AppError('Quotation not found', 404);
    if (quotation.status !== 'SENT' && quotation.status !== 'VIEWED') {
      throw new AppError(quotation.status === 'ACCEPTED' ? 'This quotation has already been accepted' : 'This quotation can no longer be accepted', 400);
    }
    if (new Date() > quotation.validUntil) {
      await prisma.quotation.update({ where: { id }, data: { status: 'EXPIRED' } });
      throw new AppError('This quotation has expired. Please contact us for an updated offer.', 400);
    }

    const reservation = await prisma.$transaction(async tx => {
      await tx.quotation.update({ where: { id }, data: { status: 'ACCEPTED', respondedAt: new Date() } });
      await tx.inquiry.update({ where: { id: quotation.inquiryId }, data: { status: 'ACCEPTED' } });

      const created = await tx.reservation.create({
        data: {
          reference: makeReference('RES'),
          quotationId: quotation.id,
          guestId: quotation.guestId,
          propertyId: quotation.propertyId,
          status: 'PENDING_PAYMENT',
          source: 'QUOTATION',
          checkInDate: quotation.checkInDate,
          checkOutDate: quotation.checkOutDate,
          adults: quotation.adults,
          children: quotation.children,
          rooms: quotation.items.reduce((acc, i) => acc + i.quantity, 0),
          specialRequests: quotation.inquiry.specialRequests,
          subtotal: quotation.subtotal,
          taxes: quotation.taxes,
          fees: quotation.fees,
          discount: quotation.discount,
          total: quotation.total,
          currency: quotation.currency,
          paymentStatus: 'PENDING',
          balanceAmount: quotation.total,
          cancellationPolicy: quotation.terms,
          assignedToId: quotation.assignedToId,
          ...(quotation.guestId ? { guests: { create: { guestId: quotation.guestId, isPrimary: true } } } : {}),
        },
      });

      let first = true;
      for (const item of quotation.items) {
        await allocateRooms(tx, {
          reservationId: created.id,
          propertyId: quotation.propertyId,
          roomTypeId: item.roomTypeId,
          checkIn: quotation.checkInDate,
          checkOut: quotation.checkOutDate,
          quantity: item.quantity,
          isFirstPrimary: first,
        });
        first = false;
      }
      const assigned = await tx.roomAssignment.findMany({ where: { reservationId: created.id } });
      for (const a of assigned) await syncRoomStatus(tx, a.roomId);
      return created;
    });

    const due = await requiredDownPayment(reservation);
    await sendEmail({
      to: quotation.guest?.email ?? quotation.inquiry.guestEmail,
      subject: `Booking received: ${reservation.reference}`,
      html: `<p>Dear ${escapeHtml(quotation.guest?.firstName ?? quotation.inquiry.guestName)},</p>
        <p>Thank you for accepting quotation ${quotation.reference}. Your rooms are now held under booking <strong>${reservation.reference}</strong>.</p>
        <p>A down payment of ${reservation.currency} ${due.toLocaleString()} confirms your reservation. Our team will send payment instructions shortly.</p>`,
    });

    emitToProperty(io, quotation.propertyId, 'quotation:accepted', { id, reservationId: reservation.id });
    emitToProperty(io, quotation.propertyId, 'reservation:created', { id: reservation.id });

    res.json({
      quotation: { id: quotation.id, reference: quotation.reference, status: 'ACCEPTED' },
      reservation: { id: reservation.id, reference: reservation.reference, total: reservation.total, currency: reservation.currency, downPayment: due },
    });
  },

  async decline(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    if (!['SENT', 'VIEWED'].includes(quotation.status)) {
      throw new AppError('Quotation cannot be declined in current status', 400);
    }

    const updated = await prisma.$transaction(async tx => {
      const q = await tx.quotation.update({ where: { id }, data: { status: 'DECLINED', respondedAt: new Date(), notes: req.body?.reason ? `${quotation.notes ?? ''}\nGuest declined: ${req.body.reason}`.trim() : quotation.notes } });
      await tx.inquiry.update({ where: { id: quotation.inquiryId }, data: { status: 'DECLINED' } });
      return q;
    });

    emitToProperty(io, quotation.propertyId, 'quotation:declined', { id });

    res.json({ quotation: updated });
  },

  async generatePDF(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: {
        property: true,
        guest: true,
        items: { include: { roomType: true } },
      },
    });

    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    const doc = new PDFDocument({ margin: 50 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="quotation-${quotation.reference}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text(quotation.property.name, { align: 'center' });
    doc.fontSize(12).text(`Quotation: ${quotation.reference}`, { align: 'center' });
    doc.moveDown();

    doc.fontSize(12).text(`Date: ${new Date().toLocaleDateString()}`);
    doc.text(`Valid Until: ${quotation.validUntil.toLocaleDateString()}`);
    doc.moveDown();

    doc.fontSize(14).text('Guest Information');
    doc.fontSize(10).text(`${quotation.guest?.firstName} ${quotation.guest?.lastName}`);
    doc.text(quotation.guest?.email || '');
    doc.text(quotation.guest?.phone || '');
    doc.moveDown();

    doc.fontSize(14).text('Stay Details');
    doc.fontSize(10).text(`Check-in: ${quotation.checkInDate.toLocaleDateString()}`);
    doc.text(`Check-out: ${quotation.checkOutDate.toLocaleDateString()}`);
    doc.text(`Adults: ${quotation.adults}, Children: ${quotation.children}`);
    doc.text(`Rooms: ${quotation.rooms}`);
    doc.moveDown();

    doc.fontSize(14).text('Room Details');
    quotation.items.forEach(item => {
      doc.fontSize(10).text(`${item.roomType.name} x${item.quantity}`);
      doc.text(`  ${item.numberOfNights} nights x ${quotation.currency} ${item.nightlyRate} = ${quotation.currency} ${item.subtotal}`);
      if (item.taxes) doc.text(`  Taxes: ${quotation.currency} ${item.taxes}`);
      if (item.fees) doc.text(`  Fees: ${quotation.currency} ${item.fees}`);
      if (item.discount) doc.text(`  Discount: -${quotation.currency} ${item.discount}`);
      doc.text(`  Total: ${quotation.currency} ${item.total}`);
    });
    doc.moveDown();

    doc.fontSize(12).text(`Subtotal: ${quotation.currency} ${quotation.subtotal}`);
    if (quotation.taxes) doc.text(`Taxes: ${quotation.currency} ${quotation.taxes}`);
    if (quotation.fees) doc.text(`Fees: ${quotation.currency} ${quotation.fees}`);
    if (quotation.discount) doc.text(`Discount: -${quotation.currency} ${quotation.discount}`);
    doc.fontSize(14).text(`Total: ${quotation.currency} ${quotation.total}`, { underline: true });
    doc.moveDown();

    if (quotation.notes) {
      doc.fontSize(12).text('Notes');
      doc.fontSize(10).text(quotation.notes);
      doc.moveDown();
    }

    if (quotation.terms) {
      doc.fontSize(12).text('Terms & Conditions');
      doc.fontSize(10).text(quotation.terms);
    }

    doc.end();
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const quotation = await prisma.quotation.findUnique({ where: { id } });
    if (!quotation) {
      throw new AppError('Quotation not found', 404);
    }

    if (quotation.status === 'ACCEPTED') {
      throw new AppError('Cannot delete accepted quotation', 400);
    }

    await prisma.quotation.delete({ where: { id } });

    emitToProperty(io, quotation.propertyId, 'quotation:deleted', { id });

    res.json({ message: 'Quotation deleted' });
  },
};