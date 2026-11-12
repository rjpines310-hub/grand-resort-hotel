import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { config } from '../config';

/**
 * The system runs a single hotel property. Every public endpoint and every
 * staff action that doesn't name a property explicitly operates on this one.
 */
export async function getPrimaryProperty() {
  const property = await prisma.property.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!property) {
    throw new AppError('No active property is configured. Run the database seed first.', 503);
  }
  return property;
}

export async function resolvePropertyId(propertyId?: unknown): Promise<string> {
  if (typeof propertyId === 'string' && propertyId) return propertyId;
  return (await getPrimaryProperty()).id;
}

/** Numeric business settings with sane defaults (percentages are 0–100). */
export const SETTING_DEFAULTS = {
  vat_rate: 12,
  service_charge_rate: 10,
  down_payment_percent: 30,
  quotation_validity_days: 7,
} as const;

export type NumericSettingKey = keyof typeof SETTING_DEFAULTS;

export async function getNumericSettings(propertyId: string): Promise<Record<NumericSettingKey, number>> {
  const rows = await prisma.hotelSetting.findMany({
    where: { propertyId, key: { in: Object.keys(SETTING_DEFAULTS) } },
  });
  const result = { ...SETTING_DEFAULTS } as Record<NumericSettingKey, number>;
  for (const row of rows) {
    const n = Number(row.value);
    if (Number.isFinite(n) && n >= 0) result[row.key as NumericSettingKey] = n;
  }
  return result;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => HTML_ESCAPES[c]);

/** Human-readable, collision-resistant reference like `RES-241109-7KQ2MZ`. */
export function generateReference(prefix: string): string {
  const d = new Date();
  const ymd = `${d.getFullYear().toString().slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const random = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  return `${prefix}-${ymd}-${random}`;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Normalise a date-only input to UTC midnight so night counts are stable across timezones. */
export function toDateOnly(input: string | Date): Date {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) throw new AppError('Invalid date', 400);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function nightsBetween(checkIn: Date, checkOut: Date): number {
  return Math.round((toDateOnly(checkOut).getTime() - toDateOnly(checkIn).getTime()) / 86_400_000);
}

/** Today's calendar date at the hotel, so a 1am arrival in Manila isn't treated as tomorrow's. */
export function todayDateOnly(): Date {
  return toDateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: config.business.defaultTimezone }).format(new Date()));
}

let cachedPrimary: { id: string; at: number } | null = null;

/**
 * Express middleware: when a request doesn't name a property, default it to the
 * primary one so single-hotel clients never have to know the property id.
 */
export async function defaultPropertyMiddleware(req: any, _res: unknown, next: (err?: unknown) => void) {
  try {
    const needsBody = ['POST', 'PUT', 'PATCH'].includes(req.method) && req.body && typeof req.body === 'object' && !Array.isArray(req.body) && !req.body.propertyId;
    const needsQuery = req.method === 'GET' && !req.query?.propertyId;
    if (needsBody || needsQuery) {
      if (!cachedPrimary || Date.now() - cachedPrimary.at > 60_000) {
        const p = await prisma.property.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } });
        cachedPrimary = p ? { id: p.id, at: Date.now() } : null;
      }
      if (cachedPrimary) {
        if (needsBody) req.body.propertyId = cachedPrimary.id;
        if (needsQuery) req.query.propertyId = cachedPrimary.id;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}
