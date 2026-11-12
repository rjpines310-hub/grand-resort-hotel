import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { getNumericSettings, nightsBetween, round2, toDateOnly } from './property';

export interface NightRate {
  date: string;
  rate: number;
  source: 'BASE' | 'WEEKEND' | 'SEASONAL' | 'RATE_PLAN';
  label?: string;
}

export interface StayQuote {
  roomTypeId: string;
  roomTypeName: string;
  ratePlanId: string | null;
  quantity: number;
  nights: number;
  nightly: NightRate[];
  averageNightlyRate: number;
  subtotal: number;
  discount: number;
  promotion: { id: string; code: string; name: string } | null;
  taxes: number;
  fees: number;
  total: number;
  currency: string;
  vatRate: number;
  serviceChargeRate: number;
}

interface QuoteInput {
  roomTypeId: string;
  checkIn: Date | string;
  checkOut: Date | string;
  quantity?: number;
  ratePlanId?: string | null;
  promotionCode?: string | null;
  promotionId?: string | null;
}

const isWeekend = (d: Date) => d.getUTCDay() === 5 || d.getUTCDay() === 6; // Fri & Sat nights

/**
 * Prices a stay night-by-night. Precedence per night:
 * active seasonal rate (rate-plan specific > room-type) > rate plan > weekend rate > base rate.
 * Discount from a valid promotion applies to the room subtotal; VAT and service charge are
 * computed on the discounted subtotal using the property's settings.
 */
export async function quoteStay(input: QuoteInput): Promise<StayQuote> {
  const checkIn = toDateOnly(input.checkIn);
  const checkOut = toDateOnly(input.checkOut);
  const quantity = Math.max(1, Number(input.quantity) || 1);
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new AppError('Check-out must be at least one night after check-in', 400);
  if (nights > 60) throw new AppError('Stays longer than 60 nights must be arranged with reservations staff', 400);

  const roomType = await prisma.roomType.findUnique({
    where: { id: input.roomTypeId },
    include: { property: true },
  });
  if (!roomType || !roomType.isActive) throw new AppError('Room type not found', 404);

  const ratePlan = input.ratePlanId
    ? await prisma.ratePlan.findFirst({ where: { id: input.ratePlanId, roomTypeId: roomType.id, isActive: true } })
    : null;
  if (input.ratePlanId && !ratePlan) throw new AppError('Rate plan not available for this room type', 400);
  if (ratePlan) {
    if (nights < ratePlan.minStay) throw new AppError(`The ${ratePlan.name} rate requires a minimum stay of ${ratePlan.minStay} nights`, 400);
    if (ratePlan.maxStay && nights > ratePlan.maxStay) throw new AppError(`The ${ratePlan.name} rate allows at most ${ratePlan.maxStay} nights`, 400);
  }

  const seasonal = await prisma.seasonalRate.findMany({
    where: {
      isActive: true,
      startDate: { lt: checkOut },
      endDate: { gte: checkIn },
      OR: [{ roomTypeId: roomType.id }, ...(ratePlan ? [{ ratePlanId: ratePlan.id }] : [])],
    },
  });

  const nightly: NightRate[] = [];
  for (let i = 0; i < nights; i++) {
    const date = new Date(checkIn.getTime() + i * 86_400_000);
    const season =
      seasonal.find(s => ratePlan && s.ratePlanId === ratePlan.id && s.startDate <= date && s.endDate >= date && nights >= s.minStay) ??
      seasonal.find(s => s.roomTypeId === roomType.id && !s.ratePlanId && s.startDate <= date && s.endDate >= date && nights >= s.minStay);

    let rate: number;
    let source: NightRate['source'];
    let label: string | undefined;
    if (season) {
      rate = Number(season.rate); source = 'SEASONAL'; label = season.name;
    } else if (ratePlan) {
      rate = Number(isWeekend(date) && ratePlan.weekendRate ? ratePlan.weekendRate : ratePlan.baseRate);
      source = 'RATE_PLAN'; label = ratePlan.name;
    } else if (isWeekend(date) && roomType.weekendRate) {
      rate = Number(roomType.weekendRate); source = 'WEEKEND';
    } else {
      rate = Number(roomType.baseRate); source = 'BASE';
    }
    nightly.push({ date: date.toISOString().slice(0, 10), rate, source, label });
  }

  const subtotal = round2(nightly.reduce((s, n) => s + n.rate, 0) * quantity);

  let discount = 0;
  let promotion: StayQuote['promotion'] = null;
  if (input.promotionCode || input.promotionId) {
    const promo = await prisma.promotion.findFirst({
      where: input.promotionId
        ? { id: input.promotionId }
        : { code: { equals: String(input.promotionCode).trim(), mode: 'insensitive' } },
    });
    const reason = validatePromotion(promo, { roomTypeId: roomType.id, checkIn, nights });
    if (reason) throw new AppError(reason, 400);
    discount = promo!.discountType === 'PERCENTAGE'
      ? round2(subtotal * Number(promo!.discountValue) / 100)
      : round2(Math.min(subtotal, Number(promo!.discountValue)));
    promotion = { id: promo!.id, code: promo!.code, name: promo!.name };
  }

  const settings = await getNumericSettings(roomType.propertyId);
  const taxable = Math.max(0, subtotal - discount);
  const taxes = round2(taxable * settings.vat_rate / 100);
  const fees = round2(taxable * settings.service_charge_rate / 100);

  return {
    roomTypeId: roomType.id,
    roomTypeName: roomType.name,
    ratePlanId: ratePlan?.id ?? null,
    quantity,
    nights,
    nightly,
    averageNightlyRate: round2(nightly.reduce((s, n) => s + n.rate, 0) / nights),
    subtotal,
    discount,
    promotion,
    taxes,
    fees,
    total: round2(taxable + taxes + fees),
    currency: roomType.property.currency,
    vatRate: settings.vat_rate,
    serviceChargeRate: settings.service_charge_rate,
  };
}

type PromotionLike = {
  isActive: boolean; startDate: Date; endDate: Date; roomTypeId: string | null; minStay: number;
  maxStay: number | null; maxUses: number | null; usedCount: number;
  bookingWindowStart: Date | null; bookingWindowEnd: Date | null;
} | null;

/** Returns a human-readable reason when the promotion can't be applied, otherwise null. */
export function validatePromotion(
  promo: PromotionLike,
  ctx: { roomTypeId: string; checkIn: Date; nights: number }
): string | null {
  const now = new Date();
  if (!promo || !promo.isActive) return 'This promo code is not valid';
  if (ctx.checkIn < toDateOnly(promo.startDate) || ctx.checkIn > promo.endDate) return 'This promo code is not valid for your travel dates';
  if (promo.bookingWindowStart && now < promo.bookingWindowStart) return 'This promotion is not open for booking yet';
  if (promo.bookingWindowEnd && now > promo.bookingWindowEnd) return 'The booking window for this promotion has closed';
  if (promo.roomTypeId && promo.roomTypeId !== ctx.roomTypeId) return 'This promo code does not apply to the selected room';
  if (ctx.nights < promo.minStay) return `This promotion requires a minimum stay of ${promo.minStay} nights`;
  if (promo.maxStay && ctx.nights > promo.maxStay) return `This promotion allows at most ${promo.maxStay} nights`;
  if (promo.maxUses != null && promo.usedCount >= promo.maxUses) return 'This promotion has been fully redeemed';
  return null;
}
