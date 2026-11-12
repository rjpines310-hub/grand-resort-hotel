import { Router, Request, Response } from 'express';
import { body, query, param } from 'express-validator';
import { prisma } from '../utils/prisma';
import { validateRequest } from '../middleware/validateRequest';
import { AppError } from '../middleware/errorHandler';
import { getNumericSettings, getPrimaryProperty, nightsBetween, toDateOnly, todayDateOnly } from '../services/property';
import { quoteStay, validatePromotion } from '../services/pricing';
import { availabilityByRoomType } from '../services/inventory';

/**
 * Unauthenticated endpoints that power the guest-facing website.
 * Everything here is read-only except quoting, and never exposes internal fields.
 */
const router = Router();

const publicRoomType = {
  id: true, name: true, code: true, description: true, capacityAdults: true, capacityChildren: true,
  maxOccupancy: true, bedConfiguration: true, sizeSqm: true, baseRate: true, weekendRate: true,
  amenities: true, images: true, sortOrder: true,
} as const;

router.get('/property', async (_req: Request, res: Response) => {
  const property = await getPrimaryProperty();
  const [settings, numeric, roomCount] = await Promise.all([
    prisma.hotelSetting.findMany({ where: { propertyId: property.id, isPublic: true } }),
    getNumericSettings(property.id),
    prisma.room.count({ where: { propertyId: property.id, isActive: true } }),
  ]);
  res.json({
    property: {
      id: property.id, name: property.name, slug: property.slug, description: property.description,
      address: property.address, city: property.city, country: property.country, postalCode: property.postalCode,
      phone: property.phone, email: property.email, website: property.website,
      latitude: property.latitude, longitude: property.longitude,
      currency: property.currency, timezone: property.timezone,
      checkInTime: property.checkInTime, checkOutTime: property.checkOutTime,
      roomCount,
    },
    settings: Object.fromEntries(settings.map(s => [s.key, s.value])),
    pricing: { vatRate: numeric.vat_rate, serviceChargeRate: numeric.service_charge_rate, downPaymentPercent: numeric.down_payment_percent },
  });
});

router.get('/room-types', async (_req: Request, res: Response) => {
  const property = await getPrimaryProperty();
  const roomTypes = await prisma.roomType.findMany({
    where: { propertyId: property.id, isActive: true },
    select: { ...publicRoomType, _count: { select: { rooms: { where: { isActive: true } } } } },
    orderBy: [{ sortOrder: 'asc' }, { baseRate: 'asc' }],
  });
  res.json({ roomTypes: roomTypes.map(({ _count, ...rt }) => ({ ...rt, roomCount: _count.rooms })), currency: property.currency });
});

router.get('/room-types/:id',
  [param('id').isUUID()],
  validateRequest,
  async (req: Request, res: Response) => {
    const property = await getPrimaryProperty();
    const roomType = await prisma.roomType.findFirst({
      where: { id: req.params.id, propertyId: property.id, isActive: true },
      select: {
        ...publicRoomType,
        ratePlans: { where: { isActive: true }, select: { id: true, name: true, description: true, baseRate: true, minStay: true, cancellationPolicy: true } },
      },
    });
    if (!roomType) throw new AppError('Room not found', 404);
    const others = await prisma.roomType.findMany({
      where: { propertyId: property.id, isActive: true, id: { not: roomType.id } },
      select: { id: true, name: true, baseRate: true, images: true, maxOccupancy: true, sizeSqm: true },
      orderBy: { sortOrder: 'asc' },
      take: 3,
    });
    res.json({ roomType, related: others, currency: property.currency });
  }
);

/** Live availability + exact price for every room type that fits the party. */
router.get('/availability',
  [
    query('checkIn').isISO8601().withMessage('Choose a check-in date'),
    query('checkOut').isISO8601().withMessage('Choose a check-out date'),
    query('adults').optional().isInt({ min: 1, max: 40 }).toInt(),
    query('children').optional().isInt({ min: 0, max: 40 }).toInt(),
    query('rooms').optional().isInt({ min: 1, max: 20 }).toInt(),
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    const property = await getPrimaryProperty();
    const checkIn = toDateOnly(String(req.query.checkIn));
    const checkOut = toDateOnly(String(req.query.checkOut));
    const adults = Number(req.query.adults ?? 2);
    const children = Number(req.query.children ?? 0);
    const rooms = Number(req.query.rooms ?? 1);

    if (checkIn < todayDateOnly()) throw new AppError('Check-in date cannot be in the past', 400);
    const nights = nightsBetween(checkIn, checkOut);
    if (nights < 1) throw new AppError('Check-out must be after check-in', 400);
    if (nights > 60) throw new AppError('For stays longer than 60 nights, please contact us directly', 400);

    const [roomTypes, availability] = await Promise.all([
      prisma.roomType.findMany({ where: { propertyId: property.id, isActive: true }, select: publicRoomType, orderBy: [{ sortOrder: 'asc' }, { baseRate: 'asc' }] }),
      availabilityByRoomType(property.id, checkIn, checkOut),
    ]);

    const results = [];
    for (const rt of roomTypes) {
      const avail = availability.find(a => a.roomTypeId === rt.id);
      const fitsParty = adults + children <= rt.maxOccupancy * rooms && adults <= rt.capacityAdults * rooms;
      const available = avail?.available ?? 0;
      const quote = available >= rooms && fitsParty
        ? await quoteStay({ roomTypeId: rt.id, checkIn, checkOut, quantity: rooms })
        : null;
      results.push({
        roomType: rt,
        available,
        fitsParty,
        bookable: Boolean(quote),
        quote: quote && {
          nights: quote.nights, averageNightlyRate: quote.averageNightlyRate, subtotal: quote.subtotal,
          taxes: quote.taxes, fees: quote.fees, total: quote.total, nightly: quote.nightly,
        },
      });
    }

    res.json({ checkIn, checkOut, nights, adults, children, rooms, currency: property.currency, results });
  }
);

/** Exact price for one room type, optionally with a promo code. */
router.post('/quote',
  [
    body('roomTypeId').isUUID(),
    body('checkIn').isISO8601(),
    body('checkOut').isISO8601(),
    body('rooms').optional().isInt({ min: 1, max: 20 }).toInt(),
    body('promotionCode').optional({ values: 'falsy' }).trim().isLength({ max: 40 }),
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    const { roomTypeId, checkIn, checkOut, rooms = 1, promotionCode } = req.body;
    if (toDateOnly(checkIn) < todayDateOnly()) throw new AppError('Check-in date cannot be in the past', 400);
    const quote = await quoteStay({ roomTypeId, checkIn, checkOut, quantity: rooms, promotionCode });
    res.json({ quote });
  }
);

/** Currently bookable promotions, shown on the Offers page. */
router.get('/offers', async (_req: Request, res: Response) => {
  const property = await getPrimaryProperty();
  const now = new Date();
  const promotions = await prisma.promotion.findMany({
    where: {
      isActive: true,
      endDate: { gte: now },
      OR: [{ roomTypeId: null }, { roomType: { propertyId: property.id } }],
      AND: [
        { OR: [{ bookingWindowEnd: null }, { bookingWindowEnd: { gte: now } }] },
      ],
    },
    include: { roomType: { select: { id: true, name: true, images: true } } },
    orderBy: { endDate: 'asc' },
  });

  res.json({
    currency: property.currency,
    offers: promotions
      .filter(p => p.maxUses == null || p.usedCount < p.maxUses)
      .map(p => ({
        id: p.id, code: p.code, name: p.name, description: p.description,
        discountType: p.discountType, discountValue: p.discountValue,
        minStay: p.minStay, maxStay: p.maxStay, startDate: p.startDate, endDate: p.endDate,
        bookingWindowEnd: p.bookingWindowEnd,
        roomType: p.roomType,
        remaining: p.maxUses != null ? p.maxUses - p.usedCount : null,
      })),
  });
});

router.post('/offers/validate',
  [body('code').trim().notEmpty(), body('roomTypeId').isUUID(), body('checkIn').isISO8601(), body('checkOut').isISO8601()],
  validateRequest,
  async (req: Request, res: Response) => {
    const { code, roomTypeId, checkIn, checkOut } = req.body;
    const promo = await prisma.promotion.findFirst({ where: { code: { equals: code, mode: 'insensitive' } } });
    const reason = validatePromotion(promo, { roomTypeId, checkIn: toDateOnly(checkIn), nights: nightsBetween(toDateOnly(checkIn), toDateOnly(checkOut)) });
    res.json({ valid: !reason, reason, promotion: !reason && promo ? { code: promo.code, name: promo.name, discountType: promo.discountType, discountValue: promo.discountValue } : null });
  }
);

/** Published CMS content blocks by type (e.g. `amenity`, `experience`, `page`). */
router.get('/content/:type',
  [param('type').trim().isLength({ min: 1, max: 40 })],
  validateRequest,
  async (req: Request, res: Response) => {
    const property = await getPrimaryProperty();
    const content = await prisma.websiteContent.findMany({
      where: { propertyId: property.id, type: req.params.type, isPublished: true },
      select: { id: true, type: true, slug: true, title: true, content: true, seoTitle: true, seoDescription: true, publishedAt: true },
      orderBy: { publishedAt: 'desc' },
    });
    res.json({ content });
  }
);

/** Approved guest reviews for social proof. */
router.get('/reviews', async (_req: Request, res: Response) => {
  const property = await getPrimaryProperty();
  const [reviews, agg] = await Promise.all([
    prisma.review.findMany({
      where: { propertyId: property.id, isApproved: true, isPublished: true },
      select: { id: true, rating: true, title: true, content: true, createdAt: true, response: true, guest: { select: { firstName: true, country: true } } },
      orderBy: { createdAt: 'desc' },
      take: 12,
    }),
    prisma.review.aggregate({ where: { propertyId: property.id, isApproved: true, isPublished: true }, _avg: { rating: true }, _count: true }),
  ]);
  res.json({ reviews, averageRating: agg._avg.rating, count: agg._count });
});

export const publicRoutes = router;
