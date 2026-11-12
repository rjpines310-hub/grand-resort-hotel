import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { nightsBetween, toDateOnly } from '../services/property';
import { validatePromotion } from '../services/pricing';

function assertDiscount(type: string, value: number) {
  if (!(value > 0)) throw new AppError('Discount must be greater than zero', 400);
  if (type === 'PERCENTAGE' && value > 100) throw new AppError('A percentage discount cannot exceed 100%', 400);
}

function assertDates(start: Date, end: Date, windowStart?: Date | null, windowEnd?: Date | null) {
  if (end < start) throw new AppError('The stay window must end after it starts', 400);
  if (windowStart && windowEnd && windowEnd < windowStart) throw new AppError('The booking window must end after it starts', 400);
}

const optDate = (v: unknown) => (v ? new Date(String(v)) : null);

export const promotionController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { roomTypeId, code, name, description, discountType, discountValue, minStay, maxStay, startDate, endDate, bookingWindowStart, bookingWindowEnd, maxUses, isActive } = req.body;

    if (roomTypeId) {
      const roomType = await prisma.roomType.findUnique({ where: { id: roomTypeId } });
      if (!roomType) throw new AppError('Room type not found', 404);
    }

    const normalizedCode = String(code).trim().toUpperCase();
    const existing = await prisma.promotion.findFirst({ where: { code: { equals: normalizedCode, mode: 'insensitive' } } });
    if (existing) throw new AppError(`Promo code ${normalizedCode} already exists`, 409);

    assertDiscount(discountType, Number(discountValue));
    const start = toDateOnly(startDate);
    const end = toDateOnly(endDate);
    assertDates(start, end, optDate(bookingWindowStart), optDate(bookingWindowEnd));
    if (maxStay && minStay && maxStay < minStay) throw new AppError('Maximum stay must be at least the minimum stay', 400);

    const promotion = await prisma.promotion.create({
      data: {
        roomTypeId: roomTypeId || null,
        code: normalizedCode,
        name,
        description,
        discountType,
        discountValue,
        minStay: minStay || 1,
        maxStay: maxStay || null,
        startDate: start,
        endDate: end,
        bookingWindowStart: optDate(bookingWindowStart),
        bookingWindowEnd: optDate(bookingWindowEnd),
        maxUses: maxUses || null,
        isActive: isActive ?? true,
      },
      include: { roomType: { select: { id: true, name: true } } },
    });

    res.status(201).json({ promotion });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, roomTypeId, isActive, search, state } = req.query;
    const now = new Date();

    const where: Prisma.PromotionWhereInput = {};
    if (roomTypeId) where.roomTypeId = String(roomTypeId);
    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (search) {
      where.OR = [
        { code: { contains: String(search), mode: 'insensitive' } },
        { name: { contains: String(search), mode: 'insensitive' } },
      ];
    }
    if (state === 'live') Object.assign(where, { isActive: true, startDate: { lte: now }, endDate: { gte: now } });
    if (state === 'scheduled') Object.assign(where, { isActive: true, startDate: { gt: now } });
    if (state === 'expired') Object.assign(where, { endDate: { lt: now } });

    const [promotions, total, live, redemptions] = await Promise.all([
      prisma.promotion.findMany({
        where,
        include: { roomType: { select: { id: true, name: true } }, _count: { select: { reservations: true } } },
        orderBy: [{ isActive: 'desc' }, { endDate: 'asc' }],
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.promotion.count({ where }),
      prisma.promotion.count({ where: { isActive: true, startDate: { lte: now }, endDate: { gte: now } } }),
      prisma.reservation.aggregate({ where: { promotionId: { not: null }, status: { notIn: ['CANCELLED'] } }, _sum: { discount: true, total: true }, _count: true }),
    ]);

    res.json({
      promotions,
      summary: {
        live,
        redemptions: redemptions._count,
        discountGiven: Number(redemptions._sum.discount || 0),
        revenueInfluenced: Number(redemptions._sum.total || 0),
      },
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.max(1, Math.ceil(total / Number(limit))) },
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const promotion = await prisma.promotion.findUnique({
      where: { id: req.params.id },
      include: {
        roomType: true,
        reservations: { select: { id: true, reference: true, total: true, discount: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!promotion) throw new AppError('Promotion not found', 404);
    res.json({ promotion });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { name, description, discountType, discountValue, minStay, maxStay, startDate, endDate, bookingWindowStart, bookingWindowEnd, maxUses, isActive, roomTypeId } = req.body;

    const promotion = await prisma.promotion.findUnique({ where: { id } });
    if (!promotion) throw new AppError('Promotion not found', 404);

    const next = {
      discountType: discountType ?? promotion.discountType,
      discountValue: discountValue ?? Number(promotion.discountValue),
      startDate: startDate ? toDateOnly(startDate) : promotion.startDate,
      endDate: endDate ? toDateOnly(endDate) : promotion.endDate,
      bookingWindowStart: bookingWindowStart !== undefined ? optDate(bookingWindowStart) : promotion.bookingWindowStart,
      bookingWindowEnd: bookingWindowEnd !== undefined ? optDate(bookingWindowEnd) : promotion.bookingWindowEnd,
    };
    assertDiscount(next.discountType, Number(next.discountValue));
    assertDates(next.startDate, next.endDate, next.bookingWindowStart, next.bookingWindowEnd);
    if (maxUses != null && maxUses < promotion.usedCount) {
      throw new AppError(`This code has already been used ${promotion.usedCount} times`, 400);
    }

    const updated = await prisma.promotion.update({
      where: { id },
      data: {
        name, description, minStay,
        maxStay: maxStay === undefined ? undefined : maxStay || null,
        maxUses: maxUses === undefined ? undefined : maxUses || null,
        isActive,
        roomTypeId: roomTypeId === undefined ? undefined : roomTypeId || null,
        ...next,
      },
      include: { roomType: { select: { id: true, name: true } } },
    });

    res.json({ promotion: updated });
  },

  /** Codes that were redeemed are deactivated instead of deleted, to keep booking history intact. */
  async delete(req: AuthenticatedRequest, res: Response) {
    const promotion = await prisma.promotion.findUnique({ where: { id: req.params.id }, include: { _count: { select: { reservations: true } } } });
    if (!promotion) throw new AppError('Promotion not found', 404);

    if (promotion._count.reservations > 0) {
      await prisma.promotion.update({ where: { id: promotion.id }, data: { isActive: false } });
      return res.json({ message: 'This code has bookings attached, so it was deactivated instead of deleted', deactivated: true });
    }

    await prisma.promotion.delete({ where: { id: promotion.id } });
    res.json({ message: 'Promotion deleted' });
  },

  async validate(req: AuthenticatedRequest, res: Response) {
    const { code, roomTypeId, checkInDate, checkOutDate } = req.body;
    const promotion = await prisma.promotion.findFirst({ where: { code: { equals: String(code).trim(), mode: 'insensitive' } } });
    const checkIn = toDateOnly(checkInDate);
    const reason = validatePromotion(promotion, { roomTypeId, checkIn, nights: nightsBetween(checkIn, toDateOnly(checkOutDate)) });
    if (reason || !promotion) return res.json({ valid: false, reason });
    res.json({ valid: true, promotion: { code: promotion.code, name: promotion.name, discountType: promotion.discountType, discountValue: promotion.discountValue } });
  },
};
