import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { sendEmail } from '../services/email';
import { emitToProperty } from '../services/socket';
import { io } from '../index';
import {
  escapeHtml, generateReference, nightsBetween, resolvePropertyId, round2, toDateOnly, todayDateOnly,
} from '../services/property';
import { quoteStay } from '../services/pricing';
import {
  ACTIVE_RESERVATION_STATUSES, allocateRooms, assertRoomFree, findAvailableRooms, syncRoomStatus,
} from '../services/inventory';
import { recalcFolio, requiredDownPayment } from '../services/folio';

const detailInclude = {
  property: { select: { id: true, name: true, currency: true, checkInTime: true, checkOutTime: true } },
  guest: true,
  guests: { include: { guest: true } },
  roomAssignments: { include: { room: { include: { roomType: { select: { id: true, name: true, code: true } } } } } },
  payments: { include: { refunds: true }, orderBy: { createdAt: 'desc' as const } },
  invoices: { include: { items: true }, orderBy: { createdAt: 'desc' as const } },
  checkIns: true,
  checkOuts: true,
  promotion: { select: { id: true, code: true, name: true } },
  quotation: { select: { id: true, reference: true } },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
  internalNotes: { include: { user: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' as const } },
} satisfies Prisma.ReservationInclude;

async function loadReservation(id: string) {
  const reservation = await prisma.reservation.findUnique({ where: { id }, include: detailInclude });
  if (!reservation) throw new AppError('Reservation not found', 404);
  return reservation;
}

/** Finds a guest by email (case-insensitive) or creates one. */
async function upsertGuest(db: Prisma.TransactionClient, g: { firstName: string; lastName: string; email: string; phone?: string }) {
  const existing = await db.guest.findFirst({ where: { email: { equals: g.email, mode: 'insensitive' } } });
  if (existing) {
    return g.phone && !existing.phone
      ? db.guest.update({ where: { id: existing.id }, data: { phone: g.phone } })
      : existing;
  }
  return db.guest.create({ data: { firstName: g.firstName, lastName: g.lastName, email: g.email.toLowerCase(), phone: g.phone } });
}

function propertyScope(req: AuthenticatedRequest) {
  return req.query.propertyId ? { propertyId: String(req.query.propertyId) } : {};
}

export const reservationController = {
  /** Live price + availability check used by the booking form before creating. */
  async quote(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, checkInDate, checkOutDate, rooms = 1, ratePlanId, promotionCode } = req.body;
    const propertyId = await resolvePropertyId(req.body.propertyId);
    const quote = await quoteStay({ roomTypeId, checkIn: checkInDate, checkOut: checkOutDate, quantity: rooms, ratePlanId, promotionCode });
    const free = await findAvailableRooms(prisma, { propertyId, roomTypeId, checkIn: toDateOnly(checkInDate), checkOut: toDateOnly(checkOutDate) });
    res.json({
      quote,
      availableRooms: free.map(r => ({ id: r.id, number: r.number, status: r.status })),
      downPayment: await requiredDownPayment({ propertyId, total: quote.total }),
    });
  },

  async create(req: AuthenticatedRequest, res: Response) {
    const {
      guestId, guest: guestInput, checkInDate, checkOutDate, adults, children = 0,
      roomTypeId, rooms = 1, roomIds = [], ratePlanId, promotionCode,
      source = 'DIRECT', specialRequests,
    } = req.body;

    const propertyId = await resolvePropertyId(req.body.propertyId);
    const checkIn = toDateOnly(checkInDate);
    const checkOut = toDateOnly(checkOutDate);
    if (checkIn < todayDateOnly()) throw new AppError('Check-in date cannot be in the past', 400);

    const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
    if (!roomType || roomType.propertyId !== propertyId) throw new AppError('Room type not found', 404);
    if (adults + children > roomType.maxOccupancy * rooms) {
      throw new AppError(`${rooms} ${roomType.name} room(s) can host at most ${roomType.maxOccupancy * rooms} guests`, 400);
    }
    if (roomIds.length > rooms) throw new AppError('More rooms selected than booked', 400);

    const quote = await quoteStay({ roomTypeId, checkIn, checkOut, quantity: rooms, ratePlanId, promotionCode });

    const reservation = await prisma.$transaction(async tx => {
      let primaryGuestId: string | null = null;
      if (guestId) {
        const g = await tx.guest.findUnique({ where: { id: guestId } });
        if (!g) throw new AppError('Guest not found', 404);
        primaryGuestId = g.id;
      } else if (guestInput?.email) {
        primaryGuestId = (await upsertGuest(tx, guestInput)).id;
      } else {
        throw new AppError('A guest is required', 400);
      }

      const created = await tx.reservation.create({
        data: {
          reference: generateReference('RES'),
          guestId: primaryGuestId,
          propertyId,
          status: 'PENDING_PAYMENT',
          source,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults,
          children,
          rooms,
          specialRequests,
          subtotal: quote.subtotal,
          taxes: quote.taxes,
          fees: quote.fees,
          discount: quote.discount,
          total: quote.total,
          currency: quote.currency,
          promotionId: quote.promotion?.id,
          paymentStatus: 'PENDING',
          paidAmount: 0,
          balanceAmount: quote.total,
          createdById: req.user!.id,
          guests: { create: { guestId: primaryGuestId, isPrimary: true } },
        },
      });

      // Specific rooms requested first, then auto-allocate the remainder.
      for (let i = 0; i < roomIds.length; i++) {
        const room = await assertRoomFree(tx, roomIds[i], created);
        if (room.roomTypeId !== roomTypeId) throw new AppError(`Room ${room.number} is not a ${roomType.name}`, 400);
        await tx.roomAssignment.create({ data: { reservationId: created.id, roomId: room.id, isPrimary: i === 0, assignedBy: req.user!.id } });
      }
      if (rooms - roomIds.length > 0) {
        await allocateRooms(tx, {
          reservationId: created.id, propertyId, roomTypeId, checkIn, checkOut,
          quantity: rooms - roomIds.length, assignedBy: req.user!.id, isFirstPrimary: roomIds.length === 0,
        });
      }

      if (quote.promotion) {
        await tx.promotion.update({ where: { id: quote.promotion.id }, data: { usedCount: { increment: 1 } } });
      }

      const assigned = await tx.roomAssignment.findMany({ where: { reservationId: created.id } });
      for (const a of assigned) await syncRoomStatus(tx, a.roomId);

      return created;
    });

    const full = await loadReservation(reservation.id);

    if (full.guest) {
      const due = await requiredDownPayment(full);
      await sendEmail({
        to: full.guest.email,
        subject: `Booking received: ${full.reference}`,
        html: `<p>Dear ${escapeHtml(full.guest.firstName)},</p>
          <p>Thank you for booking with ${escapeHtml(full.property.name)}. Your reservation <strong>${full.reference}</strong>
          for ${checkIn.toDateString()} – ${checkOut.toDateString()} is being held.</p>
          <p>Total: ${full.currency} ${Number(full.total).toLocaleString()}. A down payment of ${full.currency} ${due.toLocaleString()} confirms your booking.</p>`,
      });
    }

    emitToProperty(io, propertyId, 'reservation:created', { id: full.id, reference: full.reference });
    res.status(201).json({ reservation: full });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, status, paymentStatus, search, startDate, endDate, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;

    const where: Prisma.ReservationWhereInput = { ...propertyScope(req) };
    if (status) where.status = { in: String(status).split(',') as any };
    if (paymentStatus) where.paymentStatus = paymentStatus as any;
    if (search) {
      const s = String(search);
      where.OR = [
        { reference: { contains: s, mode: 'insensitive' } },
        { guest: { firstName: { contains: s, mode: 'insensitive' } } },
        { guest: { lastName: { contains: s, mode: 'insensitive' } } },
        { guest: { email: { contains: s, mode: 'insensitive' } } },
        { roomAssignments: { some: { room: { number: { contains: s } } } } },
      ];
    }
    if (startDate || endDate) {
      // Stays overlapping the window.
      if (endDate) where.checkInDate = { lte: toDateOnly(String(endDate)) };
      if (startDate) where.checkOutDate = { gte: toDateOnly(String(startDate)) };
    }

    const sortable = ['createdAt', 'checkInDate', 'checkOutDate', 'total', 'reference'];
    const orderBy = { [sortable.includes(String(sortBy)) ? String(sortBy) : 'createdAt']: sortOrder === 'asc' ? 'asc' : 'desc' };

    const [reservations, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        include: {
          guest: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, classification: true } },
          roomAssignments: { include: { room: { select: { id: true, number: true, status: true, roomType: { select: { id: true, name: true } } } } } },
        },
        orderBy,
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.reservation.count({ where }),
    ]);

    res.json({
      reservations,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.max(1, Math.ceil(total / Number(limit))) },
    });
  },

  async getCalendar(req: AuthenticatedRequest, res: Response) {
    const { startDate, endDate, roomTypeId } = req.query;
    const propertyId = await resolvePropertyId(req.query.propertyId);
    const start = toDateOnly(String(startDate));
    const end = toDateOnly(String(endDate));
    if (nightsBetween(start, end) > 62) throw new AppError('Calendar range is limited to two months', 400);

    const rooms = await prisma.room.findMany({
      where: { propertyId, isActive: true, ...(roomTypeId ? { roomTypeId: String(roomTypeId) } : {}) },
      include: {
        roomType: { select: { id: true, name: true, code: true } },
        assignments: {
          where: { reservation: { status: { in: [...ACTIVE_RESERVATION_STATUSES, 'CHECKED_OUT'] }, checkInDate: { lt: end }, checkOutDate: { gt: start } } },
          include: { reservation: { include: { guest: { select: { firstName: true, lastName: true } } } } },
        },
        inventoryBlocks: { where: { startDate: { lt: end }, endDate: { gt: start } } },
      },
      orderBy: [{ roomType: { sortOrder: 'asc' } }, { number: 'asc' }],
    });

    res.json({
      startDate: start,
      endDate: end,
      calendar: rooms.map(room => ({
        room: { id: room.id, number: room.number, roomType: room.roomType.name, roomTypeId: room.roomType.id, status: room.status },
        assignments: room.assignments.map(a => ({
          id: a.id,
          reservationId: a.reservation.id,
          reference: a.reservation.reference,
          checkInDate: a.reservation.checkInDate,
          checkOutDate: a.reservation.checkOutDate,
          status: a.reservation.status,
          paymentStatus: a.reservation.paymentStatus,
          guestName: a.reservation.guest ? `${a.reservation.guest.firstName} ${a.reservation.guest.lastName}` : 'Guest',
          adults: a.reservation.adults,
          children: a.reservation.children,
        })),
        blocks: room.inventoryBlocks.map(b => ({ id: b.id, startDate: b.startDate, endDate: b.endDate, reason: b.reason, type: b.type })),
      })),
    });
  },

  async getStats(req: AuthenticatedRequest, res: Response) {
    const where: Prisma.ReservationWhereInput = { ...propertyScope(req) };
    const today = todayDateOnly();
    const tomorrow = new Date(today.getTime() + 86_400_000);

    const [total, byStatus, arrivalsToday, departuresToday, inHouse, totalRooms, outstanding] = await Promise.all([
      prisma.reservation.count({ where }),
      prisma.reservation.groupBy({ by: ['status'], where, _count: true }),
      prisma.reservation.count({ where: { ...where, status: { in: ['CONFIRMED', 'PENDING_PAYMENT'] }, checkInDate: { gte: today, lt: tomorrow } } }),
      prisma.reservation.count({ where: { ...where, status: 'CHECKED_IN', checkOutDate: { lt: tomorrow } } }),
      prisma.roomAssignment.count({ where: { checkedInAt: { not: null }, checkedOutAt: null, reservation: { ...where, status: 'CHECKED_IN' } } }),
      prisma.room.count({ where: { isActive: true, ...propertyScope(req) } }),
      prisma.reservation.aggregate({ where: { ...where, status: { in: [...ACTIVE_RESERVATION_STATUSES] } }, _sum: { balanceAmount: true } }),
    ]);

    res.json({
      totalReservations: total,
      byStatus: Object.fromEntries(byStatus.map(s => [s.status, s._count])),
      arrivalsToday,
      departuresToday,
      inHouse,
      occupancyRate: totalRooms > 0 ? round2((inHouse / totalRooms) * 100) : 0,
      outstandingBalance: Number(outstanding._sum.balanceAmount || 0),
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const reservation = await loadReservation(req.params.id);
    res.json({ reservation, downPayment: await requiredDownPayment(reservation) });
  },

  /** Public "manage my booking" lookup: requires the reference AND the guest's email. */
  async getByReference(req: AuthenticatedRequest, res: Response) {
    const { reference } = req.params;
    const email = String(req.query.email || '').trim().toLowerCase();

    const reservation = await prisma.reservation.findUnique({
      where: { reference: reference.toUpperCase() },
      include: {
        property: { select: { name: true, email: true, phone: true, address: true, city: true, checkInTime: true, checkOutTime: true, currency: true } },
        guest: { select: { firstName: true, lastName: true, email: true } },
        roomAssignments: { include: { room: { select: { roomType: { select: { name: true, images: true } } } } } },
      },
    });

    if (!reservation || !email || reservation.guest?.email.toLowerCase() !== email) {
      throw new AppError('No booking matches that reference and email', 404);
    }

    const roomTypes = Array.from(new Set(reservation.roomAssignments.map(a => a.room.roomType.name)));
    res.json({
      reservation: {
        reference: reservation.reference,
        status: reservation.status,
        paymentStatus: reservation.paymentStatus,
        checkInDate: reservation.checkInDate,
        checkOutDate: reservation.checkOutDate,
        adults: reservation.adults,
        children: reservation.children,
        rooms: reservation.rooms,
        roomTypes,
        image: reservation.roomAssignments[0]?.room.roomType.images[0] ?? null,
        total: reservation.total,
        paidAmount: reservation.paidAmount,
        balanceAmount: reservation.balanceAmount,
        currency: reservation.currency,
        specialRequests: reservation.specialRequests,
        guestName: reservation.guest ? `${reservation.guest.firstName} ${reservation.guest.lastName}` : null,
        property: reservation.property,
      },
    });
  },

  /**
   * Edits stay details. Status changes are limited to confirming and no-shows;
   * check-in/out and cancellation have dedicated endpoints with their own rules.
   */
  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { status, checkInDate, checkOutDate, adults, children, specialRequests, assignedToId } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id }, include: { roomAssignments: { include: { room: true } } } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (['CHECKED_OUT', 'CANCELLED', 'NO_SHOW'].includes(reservation.status)) {
      throw new AppError(`A ${reservation.status.replace('_', ' ').toLowerCase()} reservation can no longer be edited`, 400);
    }

    const data: Prisma.ReservationUpdateInput = {};
    if (specialRequests !== undefined) data.specialRequests = specialRequests;
    if (adults !== undefined) data.adults = adults;
    if (children !== undefined) data.children = children;
    if (assignedToId !== undefined) data.assignedTo = assignedToId ? { connect: { id: assignedToId } } : { disconnect: true };

    if (status && status !== reservation.status) {
      if (status === 'CONFIRMED' && reservation.status === 'PENDING_PAYMENT') {
        // Manual guarantee (e.g. corporate account / credit card on file).
        data.status = 'CONFIRMED';
        data.confirmedAt = new Date();
      } else if (status === 'NO_SHOW' && ['PENDING_PAYMENT', 'CONFIRMED'].includes(reservation.status)) {
        if (reservation.checkInDate > todayDateOnly()) throw new AppError('A reservation can only be marked no-show on or after its arrival date', 400);
        data.status = 'NO_SHOW';
      } else {
        throw new AppError(`Use the dedicated action to move a reservation from ${reservation.status} to ${status}`, 400);
      }
    }

    const datesChanged = (checkInDate && toDateOnly(checkInDate).getTime() !== reservation.checkInDate.getTime())
      || (checkOutDate && toDateOnly(checkOutDate).getTime() !== reservation.checkOutDate.getTime());

    await prisma.$transaction(async tx => {
      if (datesChanged) {
        if (reservation.status === 'CHECKED_IN') throw new AppError('Use "Extend stay" for in-house guests', 400);
        const newIn = toDateOnly(checkInDate ?? reservation.checkInDate);
        const newOut = toDateOnly(checkOutDate ?? reservation.checkOutDate);
        if (newIn < todayDateOnly()) throw new AppError('Check-in date cannot be in the past', 400);

        // Every assigned room must remain free for the new dates.
        for (const a of reservation.roomAssignments) {
          await assertRoomFree(tx, a.roomId, { ...reservation, checkInDate: newIn, checkOutDate: newOut });
        }
        const roomTypeId = reservation.roomAssignments[0]?.room.roomTypeId;
        if (!roomTypeId) throw new AppError('Assign a room before changing dates', 400);
        const quote = await quoteStay({ roomTypeId, checkIn: newIn, checkOut: newOut, quantity: reservation.rooms, promotionId: reservation.promotionId });
        Object.assign(data, {
          checkInDate: newIn, checkOutDate: newOut,
          subtotal: quote.subtotal, discount: quote.discount, taxes: quote.taxes, fees: quote.fees, total: quote.total,
        });
      }

      await tx.reservation.update({ where: { id }, data });
      if (datesChanged) await recalcFolio(tx, id);
      if (data.status === 'NO_SHOW') {
        for (const a of reservation.roomAssignments) await syncRoomStatus(tx, a.roomId);
      } else if (datesChanged) {
        for (const a of reservation.roomAssignments) await syncRoomStatus(tx, a.roomId);
      }
    });

    const updated = await loadReservation(id);
    emitToProperty(io, reservation.propertyId, 'reservation:updated', { id });
    res.json({ reservation: updated });
  },

  async assignRoom(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { roomId } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id }, include: { roomAssignments: true } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (!['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'].includes(reservation.status)) {
      throw new AppError('Rooms can only be assigned to active reservations', 400);
    }
    if (reservation.roomAssignments.some(a => a.roomId === roomId)) throw new AppError('Room already assigned to this reservation', 409);
    if (reservation.roomAssignments.filter(a => !a.checkedOutAt).length >= reservation.rooms) {
      throw new AppError(`This reservation is for ${reservation.rooms} room(s). Use "Change room" to swap.`, 400);
    }

    await prisma.$transaction(async tx => {
      await assertRoomFree(tx, roomId, reservation);
      await tx.roomAssignment.create({
        data: { reservationId: id, roomId, isPrimary: reservation.roomAssignments.length === 0, assignedBy: req.user!.id },
      });
      await syncRoomStatus(tx, roomId);
    });

    emitToProperty(io, reservation.propertyId, 'reservation:room-assigned', { reservationId: id, roomId });
    res.json({ reservation: await loadReservation(id) });
  },

  async unassignRoom(req: AuthenticatedRequest, res: Response) {
    const { id, roomId } = req.params;

    const assignment = await prisma.roomAssignment.findUnique({
      where: { reservationId_roomId: { reservationId: id, roomId } },
      include: { reservation: true },
    });
    if (!assignment) throw new AppError('Room assignment not found', 404);
    if (assignment.checkedInAt) throw new AppError('Guest is in this room. Use "Change room" instead.', 400);

    await prisma.$transaction(async tx => {
      await tx.roomAssignment.delete({ where: { id: assignment.id } });
      await syncRoomStatus(tx, roomId);
    });

    emitToProperty(io, assignment.reservation.propertyId, 'reservation:room-unassigned', { reservationId: id, roomId });
    res.json({ reservation: await loadReservation(id) });
  },

  /**
   * Checks the party in. All assigned rooms are checked in unless a single
   * `roomId` is given. Rooms must be clean (AVAILABLE / INSPECTED / RESERVED).
   */
  async checkIn(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { roomId, idVerified, idType, idNumber, depositAmount, notes } = req.body;

    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: { roomAssignments: { include: { room: true } }, guest: true, property: true },
    });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (!['PENDING_PAYMENT', 'CONFIRMED'].includes(reservation.status)) {
      throw new AppError(`Cannot check in a reservation that is ${reservation.status.replace('_', ' ').toLowerCase()}`, 400);
    }
    if (reservation.checkInDate > todayDateOnly()) {
      throw new AppError(`This reservation arrives on ${reservation.checkInDate.toDateString()}. Change the dates to check in early.`, 400);
    }
    if (reservation.checkOutDate <= todayDateOnly()) {
      throw new AppError('The stay dates for this reservation have already passed', 400);
    }
    if (!reservation.guestId) throw new AppError('Attach a guest profile before check-in', 400);

    const targets = reservation.roomAssignments.filter(a => !a.checkedInAt && (!roomId || a.roomId === roomId));
    if (targets.length === 0) throw new AppError(roomId ? 'Room is not assigned to this reservation' : 'Assign a room before check-in', 400);

    for (const a of targets) {
      if (!['AVAILABLE', 'INSPECTED', 'RESERVED'].includes(a.room.status)) {
        throw new AppError(`Room ${a.room.number} is not ready (${a.room.status.replace('_', ' ').toLowerCase()})`, 409);
      }
    }

    const now = new Date();
    await prisma.$transaction(async tx => {
      for (const a of targets) {
        await tx.checkIn.create({
          data: {
            reservationId: id, guestId: reservation.guestId!, roomId: a.roomId, checkedInBy: req.user!.id,
            actualArrival: now, idVerified: Boolean(idVerified), idType, idNumber,
            depositAmount: depositAmount || 0, notes,
          },
        });
        await tx.roomAssignment.update({ where: { id: a.id }, data: { checkedInAt: now } });
        await tx.room.update({ where: { id: a.roomId }, data: { status: 'OCCUPIED' } });
      }
      await tx.reservation.update({
        where: { id },
        data: {
          status: 'CHECKED_IN',
          checkedInAt: reservation.checkedInAt ?? now,
          confirmedAt: reservation.confirmedAt ?? now,
        },
      });
    });

    if (reservation.guest) {
      const rooms = targets.map(t => t.room.number).join(', ');
      await sendEmail({
        to: reservation.guest.email,
        subject: `Welcome to ${reservation.property.name}`,
        html: `<p>Dear ${escapeHtml(reservation.guest.firstName)}, welcome! You are checked into room ${escapeHtml(rooms)}.
          Check-out is at ${escapeHtml(reservation.property.checkOutTime)} on ${reservation.checkOutDate.toDateString()}.</p>`,
      });
    }

    emitToProperty(io, reservation.propertyId, 'reservation:checked-in', { id });
    res.json({ reservation: await loadReservation(id) });
  },

  /**
   * Checks the party out. The folio must be settled: either the balance is
   * already zero, or `settleBalance` records a final payment with `paymentMethod`.
   * Rooms go to CLEANING with a high-priority departure housekeeping task.
   */
  async checkOut(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { paymentMethod, settleBalance, notes } = req.body;

    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: { roomAssignments: { include: { room: true } }, guest: true, property: true },
    });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (reservation.status !== 'CHECKED_IN') throw new AppError('Only in-house reservations can be checked out', 400);

    const balance = Number(reservation.balanceAmount);
    if (balance > 0 && !settleBalance) {
      throw new AppError(`Outstanding balance of ${reservation.currency} ${balance.toLocaleString()} must be settled before check-out`, 409, { balance });
    }
    if (balance > 0 && !paymentMethod) throw new AppError('Choose a payment method to settle the balance', 400);

    const now = new Date();
    const invoice = await prisma.$transaction(async tx => {
      if (balance > 0) {
        await tx.payment.create({
          data: {
            reference: generateReference('PAY'), reservationId: id, amount: balance, currency: reservation.currency,
            method: paymentMethod, type: 'BALANCE_PAYMENT', status: 'COMPLETED', processedAt: now,
            description: 'Balance settled at check-out',
          },
        });
      }

      const active = reservation.roomAssignments.filter(a => a.checkedInAt && !a.checkedOutAt);
      for (const a of active) {
        await tx.checkOut.create({
          data: {
            reservationId: id, roomId: a.roomId, checkedOutBy: req.user!.id, actualDeparture: now,
            finalAmount: balance, paymentMethod: balance > 0 ? paymentMethod : undefined, notes,
          },
        });
        await tx.roomAssignment.update({ where: { id: a.id }, data: { checkedOutAt: now } });
        await tx.room.update({ where: { id: a.roomId }, data: { status: 'CLEANING' } });
        await tx.housekeepingTask.create({
          data: { roomId: a.roomId, status: 'DIRTY', priority: 2, notes: `Departure clean after ${reservation.reference}`, checklist: { type: 'DEPARTURE' } },
        });
      }

      // Early departure: the stay ends today.
      const today = todayDateOnly();
      await tx.reservation.update({
        where: { id },
        data: {
          status: 'CHECKED_OUT',
          checkedOutAt: now,
          ...(reservation.checkOutDate > today && reservation.checkInDate < today ? { checkOutDate: today } : {}),
        },
      });
      await recalcFolio(tx, id);

      if (reservation.guestId) {
        await tx.guest.update({
          where: { id: reservation.guestId },
          data: { totalStays: { increment: 1 }, totalSpent: { increment: Number(reservation.total) }, lastStayAt: now },
        });
      }

      const nights = Math.max(1, nightsBetween(reservation.checkInDate, reservation.checkOutDate));
      const existingFinal = await tx.invoice.findFirst({ where: { reservationId: id, type: 'FINAL', status: { not: 'VOID' } } });
      if (existingFinal) return existingFinal;

      // Room-charged F&B sits on the folio total but outside the accommodation figures.
      const incidentals = round2(Number(reservation.total) - (Number(reservation.subtotal) - Number(reservation.discount) + Number(reservation.fees) + Number(reservation.taxes)));

      return tx.invoice.create({
        data: {
          reference: generateReference('INV'),
          reservationId: id,
          type: 'FINAL',
          subtotal: round2(Number(reservation.subtotal) + Math.max(0, incidentals)),
          taxes: reservation.taxes,
          fees: reservation.fees,
          discount: reservation.discount,
          total: reservation.total,
          currency: reservation.currency,
          status: 'PAID',
          issuedAt: now,
          dueDate: now,
          paidAt: now,
          items: {
            create: [
              {
                description: `Accommodation – ${reservation.rooms} room(s) × ${nights} night(s)`,
                quantity: nights * reservation.rooms,
                unitPrice: round2(Number(reservation.subtotal) / (nights * reservation.rooms)),
                total: reservation.subtotal,
              },
              ...(Number(reservation.discount) > 0 ? [{ description: 'Promotional discount', quantity: 1, unitPrice: -Number(reservation.discount), total: -Number(reservation.discount) }] : []),
              ...(Number(reservation.fees) > 0 ? [{ description: 'Service charge', quantity: 1, unitPrice: reservation.fees, total: reservation.fees }] : []),
              ...(Number(reservation.taxes) > 0 ? [{ description: 'VAT', quantity: 1, unitPrice: reservation.taxes, total: reservation.taxes }] : []),
              ...(incidentals > 0 ? [{ description: 'Food & beverage charged to room', quantity: 1, unitPrice: incidentals, total: incidentals }] : []),
            ],
          },
        },
      });
    });

    if (reservation.guest) {
      await sendEmail({
        to: reservation.guest.email,
        subject: `Thank you for staying at ${reservation.property.name}`,
        html: `<p>Dear ${escapeHtml(reservation.guest.firstName)}, thank you for staying with us. Your invoice reference is ${invoice.reference}.</p>`,
      });
    }

    emitToProperty(io, reservation.propertyId, 'reservation:checked-out', { id });
    res.json({ reservation: await loadReservation(id), invoice });
  },

  /**
   * Cancels a reservation that hasn't started. Optionally refunds part of the
   * money collected (recorded against the most recent completed payments).
   */
  async cancel(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { reason, refundAmount = 0 } = req.body;

    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: { guest: true, property: true, roomAssignments: true, payments: { include: { refunds: true }, orderBy: { createdAt: 'desc' } } },
    });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (!['PENDING_PAYMENT', 'CONFIRMED'].includes(reservation.status)) {
      throw new AppError(`A reservation that is ${reservation.status.replace('_', ' ').toLowerCase()} cannot be cancelled`, 400);
    }

    const refund = round2(Number(refundAmount) || 0);
    if (refund < 0) throw new AppError('Refund amount cannot be negative', 400);
    if (refund > Number(reservation.paidAmount)) {
      throw new AppError(`Refund cannot exceed the ${reservation.currency} ${Number(reservation.paidAmount).toLocaleString()} collected`, 400);
    }

    await prisma.$transaction(async tx => {
      await tx.reservation.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: reason },
      });

      let remaining = refund;
      for (const p of reservation.payments) {
        if (remaining <= 0) break;
        if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(p.status) || p.type === 'REFUND') continue;
        const alreadyRefunded = p.refunds.filter(r => r.status === 'COMPLETED').reduce((s, r) => s + Number(r.amount), 0);
        const refundable = Number(p.amount) - alreadyRefunded;
        if (refundable <= 0) continue;
        const portion = round2(Math.min(refundable, remaining));
        await tx.refund.create({
          data: { paymentId: p.id, amount: portion, reason: reason || 'Reservation cancelled', status: 'COMPLETED', processedAt: new Date() },
        });
        await tx.payment.update({
          where: { id: p.id },
          data: { status: portion + alreadyRefunded >= Number(p.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED', refundedAt: new Date(), refundReason: reason },
        });
        remaining = round2(remaining - portion);
      }

      if (reservation.promotionId) {
        await tx.promotion.updateMany({ where: { id: reservation.promotionId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
      }

      await recalcFolio(tx, id);
      await tx.invoice.updateMany({ where: { reservationId: id, status: { in: ['DRAFT', 'ISSUED'] } }, data: { status: 'VOID' } });
      for (const a of reservation.roomAssignments) await syncRoomStatus(tx, a.roomId);
    });

    if (reservation.guest) {
      await sendEmail({
        to: reservation.guest.email,
        subject: `Reservation cancelled: ${reservation.reference}`,
        html: `<p>Dear ${escapeHtml(reservation.guest.firstName)}, your reservation ${reservation.reference} has been cancelled.${reason ? ` Reason: ${escapeHtml(reason)}` : ''}${refund > 0 ? ` A refund of ${reservation.currency} ${refund.toLocaleString()} has been issued.` : ''}</p>`,
      });
    }

    emitToProperty(io, reservation.propertyId, 'reservation:cancelled', { id });
    res.json({ reservation: await loadReservation(id) });
  },

  /** Extends an in-house stay; extra nights are priced with the current rate rules. */
  async extend(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { newCheckOutDate } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id }, include: { roomAssignments: { include: { room: true } } } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (reservation.status !== 'CHECKED_IN') throw new AppError('Only in-house reservations can be extended', 400);

    const newCheckOut = toDateOnly(newCheckOutDate);
    if (newCheckOut <= reservation.checkOutDate) throw new AppError('New check-out must be after the current check-out date', 400);

    await prisma.$transaction(async tx => {
      // The guest's own rooms are OCCUPIED, so check overlaps directly instead of by status.
      for (const a of reservation.roomAssignments.filter(x => !x.checkedOutAt)) {
        const [clash, blocked] = await Promise.all([
          tx.roomAssignment.count({
            where: {
              roomId: a.roomId, reservationId: { not: id }, checkedOutAt: null,
              reservation: { status: { in: [...ACTIVE_RESERVATION_STATUSES] }, checkInDate: { lt: newCheckOut }, checkOutDate: { gt: reservation.checkOutDate } },
            },
          }),
          tx.inventoryBlock.count({ where: { roomId: a.roomId, startDate: { lt: newCheckOut }, endDate: { gt: reservation.checkOutDate } } }),
        ]);
        if (clash > 0 || blocked > 0) {
          throw new AppError(`Room ${a.room.number} is unavailable for the extra nights. Move the guest first.`, 409);
        }
      }

      const roomTypeId = reservation.roomAssignments[0]?.room.roomTypeId;
      if (!roomTypeId) throw new AppError('No room assigned', 400);
      const extra = await quoteStay({ roomTypeId, checkIn: reservation.checkOutDate, checkOut: newCheckOut, quantity: reservation.rooms });

      await tx.reservation.update({
        where: { id },
        data: {
          checkOutDate: newCheckOut,
          subtotal: { increment: extra.subtotal },
          taxes: { increment: extra.taxes },
          fees: { increment: extra.fees },
          total: { increment: extra.total },
        },
      });
      await recalcFolio(tx, id);
    });

    emitToProperty(io, reservation.propertyId, 'reservation:extended', { id });
    res.json({ reservation: await loadReservation(id) });
  },

  /** Moves the guest from one room to another for the remainder of the stay. */
  async changeRoom(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { currentRoomId, newRoomId } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (!['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'].includes(reservation.status)) throw new AppError('Reservation is not active', 400);

    const current = await prisma.roomAssignment.findUnique({
      where: { reservationId_roomId: { reservationId: id, roomId: currentRoomId } },
    });
    if (!current || current.checkedOutAt) throw new AppError('Current room is not assigned to this reservation', 400);

    await prisma.$transaction(async tx => {
      const newRoom = await assertRoomFree(tx, newRoomId, reservation);
      const inHouse = Boolean(current.checkedInAt);
      if (inHouse && !['AVAILABLE', 'INSPECTED', 'RESERVED'].includes(newRoom.status)) {
        throw new AppError(`Room ${newRoom.number} is not ready for a guest`, 409);
      }

      await tx.roomAssignment.delete({ where: { id: current.id } });
      await tx.roomAssignment.create({
        data: { reservationId: id, roomId: newRoomId, isPrimary: current.isPrimary, assignedBy: req.user!.id, checkedInAt: current.checkedInAt },
      });

      if (inHouse) {
        await tx.room.update({ where: { id: newRoomId }, data: { status: 'OCCUPIED' } });
        await tx.room.update({ where: { id: currentRoomId }, data: { status: 'CLEANING' } });
        await tx.housekeepingTask.create({ data: { roomId: currentRoomId, status: 'DIRTY', priority: 1, notes: `Room move – ${reservation.reference}` } });
      } else {
        await syncRoomStatus(tx, currentRoomId);
        await syncRoomStatus(tx, newRoomId);
      }
    });

    emitToProperty(io, reservation.propertyId, 'reservation:room-changed', { id });
    res.json({ reservation: await loadReservation(id) });
  },

  async addGuest(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { guestId, isPrimary } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    const guest = await prisma.guest.findUnique({ where: { id: guestId } });
    if (!guest) throw new AppError('Guest not found', 404);

    const existing = await prisma.reservationGuest.findUnique({ where: { reservationId_guestId: { reservationId: id, guestId } } });
    if (existing) throw new AppError('Guest already added to reservation', 409);

    await prisma.$transaction(async tx => {
      if (isPrimary) {
        await tx.reservationGuest.updateMany({ where: { reservationId: id, isPrimary: true }, data: { isPrimary: false } });
        await tx.reservation.update({ where: { id }, data: { guestId } });
      }
      await tx.reservationGuest.create({ data: { reservationId: id, guestId, isPrimary: Boolean(isPrimary) } });
    });

    res.json({ reservation: await loadReservation(id) });
  },

  async removeGuest(req: AuthenticatedRequest, res: Response) {
    const { id, guestId } = req.params;

    const rg = await prisma.reservationGuest.findUnique({ where: { reservationId_guestId: { reservationId: id, guestId } } });
    if (!rg) throw new AppError('Guest not found in reservation', 404);
    if (rg.isPrimary) throw new AppError('Make another guest primary before removing the lead guest', 400);

    await prisma.reservationGuest.delete({ where: { id: rg.id } });
    res.json({ reservation: await loadReservation(id) });
  },

  async addInternalNote(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const reservation = await prisma.reservation.findUnique({ where: { id } });
    if (!reservation) throw new AppError('Reservation not found', 404);

    const note = await prisma.internalNote.create({
      data: { reservationId: id, userId: req.user!.id, content: req.body.content },
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    });
    res.status(201).json({ note });
  },

  /** Hard delete is only for mistaken bookings with no money attached. */
  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const reservation = await prisma.reservation.findUnique({ where: { id }, include: { roomAssignments: true, payments: true } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (!['PENDING_PAYMENT', 'CANCELLED'].includes(reservation.status)) {
      throw new AppError('Only unpaid or cancelled reservations can be deleted', 400);
    }
    if (reservation.payments.some(p => p.status !== 'FAILED' && p.status !== 'EXPIRED')) {
      throw new AppError('This reservation has payment records. Cancel it instead to keep the audit trail.', 400);
    }

    const roomIds = reservation.roomAssignments.map(a => a.roomId);
    await prisma.$transaction(async tx => {
      await tx.reservation.delete({ where: { id } });
      for (const roomId of roomIds) await syncRoomStatus(tx, roomId);
    });

    emitToProperty(io, reservation.propertyId, 'reservation:deleted', { id });
    res.json({ message: 'Reservation deleted' });
  },
};
