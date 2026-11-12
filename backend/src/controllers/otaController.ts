import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { emitToProperty } from '../services/socket';
import { io } from '../index';
import { generateReference, nightsBetween, toDateOnly } from '../services/property';
import { allocateRooms, syncRoomStatus } from '../services/inventory';
import { recalcFolio } from '../services/folio';

const NOT_CONNECTED = 'No live connection to this channel is configured. Nothing was sent or received; connect a channel manager or the provider API to enable sync.';

/** OTA credentials are write-only: the browser only learns whether they are set. */
const safeAccount = <T extends { credentials?: unknown }>({ credentials, ...rest }: T) => ({ ...rest, hasCredentials: Boolean(credentials) });

export const otaController = {
  async createAccount(req: AuthenticatedRequest, res: Response) {
    const { propertyId, provider, name, credentials } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const account = await prisma.oTAAccount.create({
      data: { propertyId, provider, name, credentials },
    });

    res.status(201).json({ account: safeAccount(account) });
  },

  async listAccounts(req: AuthenticatedRequest, res: Response) {
    const { propertyId } = req.query;

    const where: any = {};
    if (propertyId) where.propertyId = propertyId;
    else if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      where.propertyId = { in: userProperties.map(p => p.id) };
    }

    const accounts = await prisma.oTAAccount.findMany({
      where,
      include: {
        _count: { select: { roomMappings: true, rateMappings: true, reservations: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ accounts: accounts.map(safeAccount) });
  },

  async getAccount(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const account = await prisma.oTAAccount.findUnique({
      where: { id },
      include: {
        property: true,
        roomMappings: { include: { roomType: true } },
        rateMappings: { include: { ratePlan: true } },
      },
    });

    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    res.json({ account: safeAccount(account) });
  },

  async updateAccount(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, credentials, isActive, syncEnabled } = req.body;

    const account = await prisma.oTAAccount.findUnique({ where: { id } });
    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    const updated = await prisma.oTAAccount.update({
      where: { id },
      data: { name, credentials, isActive, syncEnabled },
    });

    res.json({ account: safeAccount(updated) });
  },

  async deleteAccount(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const account = await prisma.oTAAccount.findUnique({ where: { id } });
    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    await prisma.oTAAccount.delete({ where: { id } });

    res.json({ message: 'OTA account deleted' });
  },

  async createRoomMapping(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { roomTypeId, externalRoomId, externalRoomName } = req.body;

    const account = await prisma.oTAAccount.findUnique({ where: { id } });
    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
    if (!roomType || roomType.propertyId !== account.propertyId) {
      throw new AppError('Room type not found', 404);
    }

    const existing = await prisma.oTARoomMapping.findUnique({
      where: { otaAccountId_roomTypeId: { otaAccountId: id, roomTypeId } },
    });
    if (existing) {
      throw new AppError('Room mapping already exists', 409);
    }

    const mapping = await prisma.oTARoomMapping.create({
      data: { otaAccountId: id, roomTypeId, externalRoomId, externalRoomName },
      include: { roomType: true },
    });

    res.status(201).json({ mapping });
  },

  async listRoomMappings(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const mappings = await prisma.oTARoomMapping.findMany({
      where: { otaAccountId: id },
      include: { roomType: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ mappings });
  },

  async deleteRoomMapping(req: AuthenticatedRequest, res: Response) {
    const { id, mappingId } = req.params;

    const mapping = await prisma.oTARoomMapping.findUnique({ where: { id: mappingId } });
    if (!mapping || mapping.otaAccountId !== id) {
      throw new AppError('Room mapping not found', 404);
    }

    await prisma.oTARoomMapping.delete({ where: { id: mappingId } });

    res.json({ message: 'Room mapping deleted' });
  },

  async createRateMapping(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { ratePlanId, externalRateId, externalRateName } = req.body;

    const account = await prisma.oTAAccount.findUnique({ where: { id } });
    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    const ratePlan = await prisma.ratePlan.findUnique({ where: { id: ratePlanId } });
    if (!ratePlan) {
      throw new AppError('Rate plan not found', 404);
    }

    const roomType = await prisma.roomType.findUnique({ where: { id: ratePlan.roomTypeId } });
    if (!roomType || roomType.propertyId !== account.propertyId) {
      throw new AppError('Rate plan does not belong to this property', 400);
    }

    const existing = await prisma.oTARateMapping.findUnique({
      where: { otaAccountId_ratePlanId: { otaAccountId: id, ratePlanId } },
    });
    if (existing) {
      throw new AppError('Rate mapping already exists', 409);
    }

    const mapping = await prisma.oTARateMapping.create({
      data: { otaAccountId: id, ratePlanId, externalRateId, externalRateName },
      include: { ratePlan: true },
    });

    res.status(201).json({ mapping });
  },

  async listRateMappings(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const mappings = await prisma.oTARateMapping.findMany({
      where: { otaAccountId: id },
      include: { ratePlan: { include: { roomType: true } } },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ mappings });
  },

  async deleteRateMapping(req: AuthenticatedRequest, res: Response) {
    const { id, mappingId } = req.params;

    const mapping = await prisma.oTARateMapping.findUnique({ where: { id: mappingId } });
    if (!mapping || mapping.otaAccountId !== id) {
      throw new AppError('Rate mapping not found', 404);
    }

    await prisma.oTARateMapping.delete({ where: { id: mappingId } });

    res.json({ message: 'Rate mapping deleted' });
  },

  async sync(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { type } = req.body;

    const account = await prisma.oTAAccount.findUnique({ where: { id } });
    if (!account) {
      throw new AppError('OTA account not found', 404);
    }

    if (!account.syncEnabled) {
      throw new AppError('Sync is disabled for this account', 400);
    }

    // Record the attempt honestly: no provider API is integrated, so nothing can sync.
    await prisma.oTASyncLog.create({
      data: {
        otaAccountId: id,
        userId: req.user!.id,
        type,
        status: 'FAILED',
        errorMessage: NOT_CONNECTED,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });

    throw new AppError(NOT_CONNECTED, 501);
  },

  async getSyncLogs(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { limit = 50 } = req.query;

    const logs = await prisma.oTASyncLog.findMany({
      where: { otaAccountId: id },
      orderBy: { startedAt: 'desc' },
      take: Number(limit),
    });

    res.json({ logs });
  },

  async listReservations(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, otaAccountId, imported } = req.query;

    const where: any = {};
    if (otaAccountId) where.otaAccountId = otaAccountId;
    if (imported !== undefined) where.reservationId = imported === 'true' ? { not: null } : null;

    if (req.user?.role !== 'SUPER_ADMIN') {
      const userProperties = await prisma.property.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      const accounts = await prisma.oTAAccount.findMany({ where: { propertyId: { in: userProperties.map(p => p.id) } }, select: { id: true } });
      where.otaAccountId = { in: accounts.map(a => a.id) };
    }

    const [reservations, total] = await Promise.all([
      prisma.oTAReservation.findMany({
        where,
        include: {
          otaAccount: { select: { name: true, provider: true } },
          reservation: { select: { reference: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.oTAReservation.count({ where }),
    ]);

    res.json({
      reservations,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async importReservation(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const otaReservation = await prisma.oTAReservation.findUnique({
      where: { id },
      include: { otaAccount: { include: { property: true } } },
    });
    if (!otaReservation) {
      throw new AppError('OTA reservation not found', 404);
    }

    if (otaReservation.reservationId) {
      throw new AppError('Already imported', 400);
    }

    const propertyId = otaReservation.otaAccount.propertyId;
    const roomType = await prisma.roomType.findFirst({
      where: { propertyId, name: { equals: otaReservation.roomTypeName, mode: 'insensitive' } },
    });
    if (!roomType) {
      throw new AppError(`No room type named "${otaReservation.roomTypeName}" exists here. Map or rename it first.`, 400);
    }

    const checkIn = toDateOnly(otaReservation.checkInDate);
    const checkOut = toDateOnly(otaReservation.checkOutDate);
    if (nightsBetween(checkIn, checkOut) < 1) throw new AppError('This OTA booking has invalid dates', 400);

    const reservation = await prisma.$transaction(async tx => {
      const [firstName, ...others] = otaReservation.guestName.trim().split(/\s+/);
      const email = otaReservation.guestEmail || `${otaReservation.externalRef.toLowerCase()}@ota.invalid`;
      const guest = await tx.guest.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
        ?? await tx.guest.create({ data: { firstName, lastName: others.join(' ') || '-', email, phone: otaReservation.guestPhone } });

      const created = await tx.reservation.create({
        data: {
          reference: generateReference('OTA'),
          guestId: guest.id,
          propertyId,
          status: 'CONFIRMED',
          source: 'OTA',
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults: otaReservation.adults,
          children: otaReservation.children,
          rooms: 1,
          subtotal: otaReservation.totalAmount,
          taxes: 0,
          fees: 0,
          discount: 0,
          total: otaReservation.totalAmount,
          currency: otaReservation.currency,
          paymentStatus: 'PENDING',
          balanceAmount: otaReservation.totalAmount,
          confirmedAt: new Date(),
          guests: { create: { guestId: guest.id, isPrimary: true } },
        },
      });

      // Throws a 409 when no room is free, which rolls the whole import back.
      await allocateRooms(tx, { reservationId: created.id, propertyId, roomTypeId: roomType.id, checkIn, checkOut, quantity: 1, assignedBy: req.user!.id });
      await tx.oTAReservation.update({ where: { id }, data: { reservationId: created.id, importedAt: new Date() } });
      await recalcFolio(tx, created.id);
      return created;
    }, { timeout: 15000 });

    const assigned = await prisma.roomAssignment.findMany({ where: { reservationId: reservation.id } });
    await Promise.all(assigned.map(a => syncRoomStatus(prisma, a.roomId)));

    emitToProperty(io, otaReservation.otaAccount.propertyId, 'reservation:ota-imported', { reservation, otaReservation });

    res.json({ reservation });
  },
};
