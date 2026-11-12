import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sendEmail } from '../services/email';
import { emitToProperty, emitToRole } from '../services/socket';
import { io } from '../index';
import { config } from '../config';
import { escapeHtml, generateReference as makeReference, resolvePropertyId, toDateOnly, todayDateOnly, nightsBetween } from '../services/property';

const generateReference = () => makeReference('INQ');

export const inquiryController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const {
      propertyId,
      checkInDate,
      checkOutDate,
      adults,
      children,
      rooms,
      guestName,
      guestEmail,
      guestPhone,
      preferredRoomTypeId,
      specialRequests,
    } = req.body;

    const checkIn = toDateOnly(checkInDate);
    const checkOut = toDateOnly(checkOutDate);

    if (checkIn >= checkOut) {
      throw new AppError('Check-out date must be after check-in date', 400);
    }
    if (checkIn < todayDateOnly()) {
      throw new AppError('Check-in date cannot be in the past', 400);
    }
    if (nightsBetween(checkIn, checkOut) > 60) {
      throw new AppError('For stays longer than 60 nights, please contact us directly', 400);
    }

    const property = await prisma.property.findUnique({ where: { id: await resolvePropertyId(propertyId) } });
    if (!property || !property.isActive) {
      throw new AppError('Property not found', 404);
    }

    if (preferredRoomTypeId) {
      const rt = await prisma.roomType.findFirst({ where: { id: preferredRoomTypeId, propertyId: property.id, isActive: true } });
      if (!rt) throw new AppError('Selected room type is not available', 400);
      if (adults + (children || 0) > rt.maxOccupancy * rooms) {
        throw new AppError(`${rooms} ${rt.name} room(s) can host at most ${rt.maxOccupancy * rooms} guests. Add rooms or choose a larger room.`, 400);
      }
    }

    const nameParts = String(guestName).trim().split(/\s+/);
    let guest = await prisma.guest.findFirst({ where: { email: { equals: guestEmail, mode: 'insensitive' } } });
    if (!guest) {
      guest = await prisma.guest.create({
        data: {
          firstName: nameParts[0],
          lastName: nameParts.slice(1).join(' ') || '-',
          email: String(guestEmail).toLowerCase(),
          phone: guestPhone || null,
        },
      });
    } else if (guestPhone && !guest.phone) {
      guest = await prisma.guest.update({ where: { id: guest.id }, data: { phone: guestPhone } });
    }

    const reference = generateReference();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const inquiry = await prisma.inquiry.create({
      data: {
        reference,
        propertyId: property.id,
        guestId: guest.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults,
        children: children || 0,
        rooms,
        preferredRoomTypeId,
        guestName,
        guestEmail,
        guestPhone,
        specialRequests,
        expiresAt,
        source: req.user ? 'STAFF' : 'WEBSITE',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
      include: {
        property: true,
        guest: true,
        preferredRoomType: true,
      },
    });

    await sendEmail({
      to: property.email || config.email.fromEmail,
      subject: `New Inquiry: ${reference}`,
      template: 'inquiry-received',
      data: {
        reference: inquiry.reference,
        guestName: inquiry.guestName,
        guestEmail: inquiry.guestEmail,
        checkInDate: inquiry.checkInDate.toLocaleDateString(),
        checkOutDate: inquiry.checkOutDate.toLocaleDateString(),
        rooms: inquiry.rooms,
      },
    });

    await sendEmail({
      to: inquiry.guestEmail,
      subject: `We received your request – ${inquiry.reference}`,
      html: `<p>Dear ${escapeHtml(nameParts[0])},</p>
        <p>Thank you for your interest in ${escapeHtml(property.name)}. Our reservations team will reply with a personalised quotation within 24 hours.</p>
        <p>Your reference: <strong>${inquiry.reference}</strong></p>`,
    });

    const summary = { id: inquiry.id, reference: inquiry.reference, guestName: inquiry.guestName };
    emitToProperty(io, property.id, 'inquiry:created', summary);
    emitToRole(io, 'RESERVATION_OFFICER', 'inquiry:created', summary);
    emitToRole(io, 'GENERAL_MANAGER', 'inquiry:created', summary);

    // Public response: no internal fields.
    res.status(201).json({
      inquiry: {
        reference: inquiry.reference,
        checkInDate: inquiry.checkInDate,
        checkOutDate: inquiry.checkOutDate,
        adults: inquiry.adults,
        children: inquiry.children,
        rooms: inquiry.rooms,
        guestName: inquiry.guestName,
        guestEmail: inquiry.guestEmail,
        preferredRoomType: inquiry.preferredRoomType ? { id: inquiry.preferredRoomType.id, name: inquiry.preferredRoomType.name } : null,
        status: inquiry.status,
      },
    });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const {
      page = 1,
      limit = 20,
      status,
      search,
      startDate,
      endDate,
    } = req.query;

    const where: any = {
      propertyId: req.user?.role === 'SUPER_ADMIN' ? undefined : undefined,
    };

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
        { guestName: { contains: search, mode: 'insensitive' } },
        { guestEmail: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const [inquiries, total] = await Promise.all([
      prisma.inquiry.findMany({
        where,
        include: {
          property: { select: { id: true, name: true } },
          guest: { select: { id: true, firstName: true, lastName: true, email: true } },
          preferredRoomType: { select: { id: true, name: true } },
          assignedTo: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { messages: true, quotations: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.inquiry.count({ where }),
    ]);

    res.json({
      inquiries,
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

    const [total, byStatus, recent] = await Promise.all([
      prisma.inquiry.count({ where }),
      prisma.inquiry.groupBy({
        by: ['status'],
        where,
        _count: true,
      }),
      prisma.inquiry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          property: { select: { name: true } },
          guest: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    res.json({
      total,
      byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
      recent,
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const inquiry = await prisma.inquiry.findUnique({
      where: { id },
      include: {
        property: true,
        guest: true,
        preferredRoomType: true,
        assignedTo: { select: { id: true, firstName: true, lastName: true, email: true } },
        messages: { orderBy: { createdAt: 'asc' } },
        quotations: {
          orderBy: { version: 'desc' },
          include: { items: { include: { roomType: true } } },
        },
        internalNotes: {
          include: { user: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    res.json({ inquiry });
  },

  /** Public status lookup — requires the reference and the email used on the request. */
  async getByReference(req: AuthenticatedRequest, res: Response) {
    const { reference } = req.params;
    const email = String(req.query.email || '').trim().toLowerCase();

    const inquiry = await prisma.inquiry.findUnique({
      where: { reference: reference.toUpperCase() },
      include: {
        property: { select: { id: true, name: true, email: true, phone: true, address: true, city: true } },
        preferredRoomType: { select: { id: true, name: true, images: true, baseRate: true } },
        quotations: {
          where: { status: { in: ['SENT', 'VIEWED', 'ACCEPTED'] } },
          orderBy: { version: 'desc' },
          take: 1,
          include: { items: { include: { roomType: true } } },
        },
      },
    });

    if (!inquiry || inquiry.guestEmail.toLowerCase() !== email) {
      throw new AppError('No request matches that reference and email', 404);
    }

    const { ipAddress, userAgent, assignedToId, guestId, ...publicFields } = inquiry;
    res.json({ inquiry: publicFields });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, assignedToId, specialRequests } = req.body;

    const inquiry = await prisma.inquiry.findUnique({ where: { id } });
    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    const updateData: any = {};
    if (status && status !== inquiry.status) {
      if (['ACCEPTED', 'QUOTED'].includes(status)) {
        throw new AppError('This status is set automatically when a quotation is sent or accepted', 400);
      }
      if (inquiry.status === 'ACCEPTED') throw new AppError('This inquiry has already been converted to a reservation', 400);
      updateData.status = status;
    }
    if (assignedToId) updateData.assignedToId = assignedToId;
    if (specialRequests !== undefined) updateData.specialRequests = specialRequests;
    if (status && status !== 'NEW' && !inquiry.respondedAt) {
      updateData.respondedAt = new Date();
    }

    const updated = await prisma.inquiry.update({
      where: { id },
      data: updateData,
      include: {
        property: true,
        guest: true,
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    emitToProperty(io, inquiry.propertyId, 'inquiry:updated', updated);

    res.json({ inquiry: updated });
  },

  async addMessage(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { content, isInternal } = req.body;

    const inquiry = await prisma.inquiry.findUnique({ where: { id } });
    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    const message = await prisma.inquiryMessage.create({
      data: {
        inquiryId: id,
        senderId: req.user!.id,
        senderType: 'STAFF',
        content,
        isInternal: isInternal || false,
      },
    });

    if (!isInternal) {
      await sendEmail({
        to: inquiry.guestEmail,
        subject: `Message regarding your inquiry ${inquiry.reference}`,
        html: `
          <p>Dear ${escapeHtml(inquiry.guestName)},</p>
          <p>${escapeHtml(content).replace(/\n/g, '<br/>')}</p>
          <p>Reference: ${inquiry.reference}</p>
        `,
        text: `Dear ${inquiry.guestName},\n\n${content}\n\nReference: ${inquiry.reference}`,
      });
      if (inquiry.status === 'NEW') {
        await prisma.inquiry.update({ where: { id }, data: { status: 'IN_PROGRESS', respondedAt: new Date() } });
      }
    }

    emitToProperty(io, inquiry.propertyId, 'inquiry:message', { inquiryId: id, message });

    res.status(201).json({ message });
  },

  async addInternalNote(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { content } = req.body;

    const inquiry = await prisma.inquiry.findUnique({ where: { id } });
    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    const note = await prisma.internalNote.create({
      data: {
        inquiryId: id,
        userId: req.user!.id,
        content,
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.status(201).json({ note });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const inquiry = await prisma.inquiry.findUnique({ where: { id } });
    if (!inquiry) {
      throw new AppError('Inquiry not found', 404);
    }

    if (inquiry.status === 'ACCEPTED') {
      throw new AppError('Accepted inquiries are linked to reservations and cannot be deleted', 400);
    }

    await prisma.inquiry.delete({ where: { id } });

    emitToProperty(io, inquiry.propertyId, 'inquiry:deleted', { id });

    res.json({ message: 'Inquiry deleted' });
  },
};
