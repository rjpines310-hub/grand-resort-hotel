import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getPrimaryProperty, nightsBetween, round2, toDateOnly } from '../services/property';

const DAY = 86_400_000;
const SOLD_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'] as const;

/** Parses `startDate` / `endDate` (inclusive, date-only); defaults to the last 30 days. */
function parseRange(req: AuthenticatedRequest) {
  const end = req.query.endDate ? toDateOnly(String(req.query.endDate)) : toDateOnly(new Date());
  const start = req.query.startDate ? toDateOnly(String(req.query.startDate)) : new Date(end.getTime() - 29 * DAY);
  if (end < start) throw new AppError('End date must be on or after start date', 400);
  const days = nightsBetween(start, end) + 1;
  if (days > 366) throw new AppError('Reports are limited to one year at a time', 400);
  const endExclusive = new Date(end.getTime() + DAY);
  return { start, end, endExclusive, days };
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function bucketKey(d: Date, interval: string) {
  if (interval === 'month') return isoDay(d).slice(0, 7);
  if (interval === 'week') {
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
    return isoDay(monday);
  }
  return isoDay(d);
}

/**
 * Night-by-night room statistics for the range. Room revenue for each reservation
 * (subtotal − discount, i.e. net of tax/service) is spread evenly across its nights
 * and rooms, giving consistent Occupancy, ADR and RevPAR.
 */
export async function stayNights(propertyId: string, start: Date, endExclusive: Date) {
  const [rooms, reservations, blocks] = await Promise.all([
    prisma.room.findMany({ where: { propertyId, isActive: true }, select: { id: true, roomTypeId: true, roomType: { select: { name: true } } } }),
    prisma.reservation.findMany({
      where: { propertyId, status: { in: [...SOLD_STATUSES] }, checkInDate: { lt: endExclusive }, checkOutDate: { gt: start } },
      select: {
        id: true, checkInDate: true, checkOutDate: true, rooms: true, subtotal: true, discount: true, source: true,
        roomAssignments: { select: { room: { select: { roomTypeId: true } } } },
      },
    }),
    prisma.inventoryBlock.findMany({
      where: { room: { propertyId }, startDate: { lt: endExclusive }, endDate: { gt: start } },
      select: { roomId: true, startDate: true, endDate: true },
    }),
  ]);

  const days: Record<string, { sold: number; revenue: number; outOfOrder: number }> = {};
  for (let t = start.getTime(); t < endExclusive.getTime(); t += DAY) days[isoDay(new Date(t))] = { sold: 0, revenue: 0, outOfOrder: 0 };

  const typeNames = new Map(rooms.map(r => [r.roomTypeId, r.roomType.name]));
  const byType: Record<string, { name: string; rooms: number; sold: number; revenue: number }> = {};
  for (const r of rooms) {
    byType[r.roomTypeId] ??= { name: r.roomType.name, rooms: 0, sold: 0, revenue: 0 };
    byType[r.roomTypeId].rooms++;
  }

  for (const res of reservations) {
    const nights = Math.max(1, nightsBetween(res.checkInDate, res.checkOutDate));
    const roomCount = Math.max(1, res.rooms);
    const perRoomNight = (Number(res.subtotal) - Number(res.discount)) / (nights * roomCount);
    const types = res.roomAssignments.map(a => a.room.roomTypeId);

    for (let t = res.checkInDate.getTime(); t < res.checkOutDate.getTime(); t += DAY) {
      const key = isoDay(new Date(t));
      if (!days[key]) continue;
      days[key].sold += roomCount;
      days[key].revenue += perRoomNight * roomCount;
      for (let i = 0; i < roomCount; i++) {
        const typeId = types[i] ?? types[0];
        if (typeId && byType[typeId]) {
          byType[typeId].sold++;
          byType[typeId].revenue += perRoomNight;
        }
      }
    }
  }

  for (const b of blocks) {
    for (let t = Math.max(b.startDate.getTime(), start.getTime()); t < Math.min(b.endDate.getTime(), endExclusive.getTime()); t += DAY) {
      const key = isoDay(new Date(t));
      if (days[key]) days[key].outOfOrder++;
    }
  }

  const totalRooms = rooms.length;
  const series = Object.entries(days).map(([date, d]) => {
    const available = Math.max(0, totalRooms - d.outOfOrder);
    return {
      date,
      roomsAvailable: available,
      roomsSold: d.sold,
      roomRevenue: round2(d.revenue),
      occupancy: available > 0 ? round2((d.sold / available) * 100) : 0,
      adr: d.sold > 0 ? round2(d.revenue / d.sold) : 0,
      revpar: available > 0 ? round2(d.revenue / available) : 0,
    };
  });

  const sold = series.reduce((s, d) => s + d.roomsSold, 0);
  const available = series.reduce((s, d) => s + d.roomsAvailable, 0);
  const revenue = series.reduce((s, d) => s + d.roomRevenue, 0);
  const nightsInRange = series.length;

  return {
    totalRooms,
    series,
    totals: {
      roomNightsSold: sold,
      roomNightsAvailable: available,
      roomRevenue: round2(revenue),
      occupancy: available > 0 ? round2((sold / available) * 100) : 0,
      adr: sold > 0 ? round2(revenue / sold) : 0,
      revpar: available > 0 ? round2(revenue / available) : 0,
    },
    byRoomType: Object.entries(byType).map(([id, t]) => ({
      roomTypeId: id,
      name: t.name ?? typeNames.get(id),
      rooms: t.rooms,
      roomNightsSold: t.sold,
      revenue: round2(t.revenue),
      occupancy: t.rooms > 0 ? round2((t.sold / (t.rooms * nightsInRange)) * 100) : 0,
      adr: t.sold > 0 ? round2(t.revenue / t.sold) : 0,
    })).sort((a, b) => b.revenue - a.revenue),
  };
}

export const reportController = {
  /** Cash-basis revenue: money collected (net of refunds) bucketed by day/week/month. */
  async getRevenueReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const interval = String(req.query.interval || 'day');

    const [payments, refunds] = await Promise.all([
      prisma.payment.findMany({
        where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, type: { not: 'REFUND' }, processedAt: { gte: start, lt: endExclusive } },
        select: { amount: true, method: true, type: true, processedAt: true, reservation: { select: { source: true } } },
      }),
      prisma.refund.findMany({ where: { status: 'COMPLETED', processedAt: { gte: start, lt: endExclusive } }, select: { amount: true, processedAt: true } }),
    ]);

    const buckets: Record<string, { period: string; collected: number; refunded: number; net: number; count: number }> = {};
    for (let t = start.getTime(); t < endExclusive.getTime(); t += DAY) {
      const k = bucketKey(new Date(t), interval);
      buckets[k] ??= { period: k, collected: 0, refunded: 0, net: 0, count: 0 };
    }
    const byMethod: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    for (const p of payments) {
      const k = bucketKey(p.processedAt!, interval);
      if (!buckets[k]) continue;
      buckets[k].collected += Number(p.amount);
      buckets[k].count++;
      byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
      bySource[p.reservation.source] = (bySource[p.reservation.source] || 0) + Number(p.amount);
    }
    for (const r of refunds) {
      const k = bucketKey(r.processedAt!, interval);
      if (buckets[k]) buckets[k].refunded += Number(r.amount);
    }
    const series = Object.values(buckets).map(b => ({ ...b, collected: round2(b.collected), refunded: round2(b.refunded), net: round2(b.collected - b.refunded) }));
    const collected = series.reduce((s, b) => s + b.collected, 0);
    const refunded = series.reduce((s, b) => s + b.refunded, 0);

    res.json({
      report: {
        series,
        totals: { collected: round2(collected), refunded: round2(refunded), net: round2(collected - refunded), transactions: payments.length },
        byMethod: Object.entries(byMethod).map(([method, amount]) => ({ method, amount: round2(amount) })).sort((a, b) => b.amount - a.amount),
        bySource: Object.entries(bySource).map(([source, amount]) => ({ source, amount: round2(amount) })).sort((a, b) => b.amount - a.amount),
      },
    });
  },

  async getOccupancyReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const property = await getPrimaryProperty();
    const data = await stayNights(property.id, start, endExclusive);
    res.json({ report: data });
  },

  async getADRReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const property = await getPrimaryProperty();
    const { totals, series } = await stayNights(property.id, start, endExclusive);
    res.json({ report: { adr: totals.adr, roomRevenue: totals.roomRevenue, roomNightsSold: totals.roomNightsSold, series: series.map(s => ({ date: s.date, adr: s.adr })) } });
  },

  async getRevPARReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const property = await getPrimaryProperty();
    const { totals, series } = await stayNights(property.id, start, endExclusive);
    res.json({ report: { revpar: totals.revpar, roomRevenue: totals.roomRevenue, roomNightsAvailable: totals.roomNightsAvailable, series: series.map(s => ({ date: s.date, revpar: s.revpar })) } });
  },

  async getRoomPerformanceReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const property = await getPrimaryProperty();
    const { byRoomType } = await stayNights(property.id, start, endExclusive);
    res.json({ report: byRoomType });
  },

  /** Bookings made in the range: pace, lead time, length of stay, status mix. */
  async getReservationReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const where: Prisma.ReservationWhereInput = { createdAt: { gte: start, lt: endExclusive } };

    const reservations = await prisma.reservation.findMany({
      where,
      select: { status: true, source: true, total: true, createdAt: true, checkInDate: true, checkOutDate: true, adults: true, children: true },
    });

    const byStatus: Record<string, number> = {};
    const bySource: Record<string, { count: number; revenue: number }> = {};
    let lead = 0; let los = 0; let guests = 0; let value = 0;
    for (const r of reservations) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      bySource[r.source] ??= { count: 0, revenue: 0 };
      bySource[r.source].count++;
      if (r.status !== 'CANCELLED') bySource[r.source].revenue += Number(r.total);
      lead += Math.max(0, nightsBetween(r.createdAt, r.checkInDate));
      los += nightsBetween(r.checkInDate, r.checkOutDate);
      guests += r.adults + r.children;
      if (r.status !== 'CANCELLED') value += Number(r.total);
    }
    const n = reservations.length || 1;

    res.json({
      report: {
        total: reservations.length,
        bookedValue: round2(value),
        averageLeadTimeDays: round2(lead / n),
        averageLengthOfStay: round2(los / n),
        averagePartySize: round2(guests / n),
        byStatus,
        bySource: Object.entries(bySource).map(([source, v]) => ({ source, ...v, revenue: round2(v.revenue) })).sort((a, b) => b.count - a.count),
      },
    });
  },

  async getCancellationReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const [cancelled, created, noShows] = await Promise.all([
      prisma.reservation.findMany({
        where: { status: 'CANCELLED', cancelledAt: { gte: start, lt: endExclusive } },
        select: { reference: true, total: true, cancellationReason: true, cancelledAt: true, checkInDate: true, source: true, guest: { select: { firstName: true, lastName: true } } },
        orderBy: { cancelledAt: 'desc' },
      }),
      prisma.reservation.count({ where: { createdAt: { gte: start, lt: endExclusive } } }),
      prisma.reservation.count({ where: { status: 'NO_SHOW', checkInDate: { gte: start, lt: endExclusive } } }),
    ]);

    const reasons: Record<string, number> = {};
    for (const c of cancelled) {
      const r = (c.cancellationReason || 'Not specified').trim();
      reasons[r] = (reasons[r] || 0) + 1;
    }

    res.json({
      report: {
        count: cancelled.length,
        noShows,
        cancellationRate: created > 0 ? round2((cancelled.length / created) * 100) : 0,
        lostRevenue: round2(cancelled.reduce((s, c) => s + Number(c.total), 0)),
        reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
        recent: cancelled.slice(0, 20),
      },
    });
  },

  async getPaymentReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const where: Prisma.PaymentWhereInput = { createdAt: { gte: start, lt: endExclusive } };
    const [byMethod, byType, byStatus] = await Promise.all([
      prisma.payment.groupBy({ by: ['method'], where: { ...where, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, _sum: { amount: true }, _count: true }),
      prisma.payment.groupBy({ by: ['type'], where: { ...where, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, _sum: { amount: true }, _count: true }),
      prisma.payment.groupBy({ by: ['status'], where, _sum: { amount: true }, _count: true }),
    ]);
    const shape = <T extends string>(rows: Array<Record<T, any> & { _sum: { amount: Prisma.Decimal | null }; _count: number }>, key: T) =>
      rows.map(r => ({ [key]: r[key], amount: Number(r._sum.amount || 0), count: r._count }));
    res.json({ report: { byMethod: shape(byMethod as any, 'method'), byType: shape(byType as any, 'type'), byStatus: shape(byStatus as any, 'status') } });
  },

  /** Open folios with money still owed, oldest arrival first. */
  async getOutstandingReport(_req: AuthenticatedRequest, res: Response) {
    const where: Prisma.ReservationWhereInput = { status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] }, balanceAmount: { gt: 0 } };
    const [outstanding, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        select: {
          id: true, reference: true, status: true, checkInDate: true, checkOutDate: true, total: true, paidAmount: true, balanceAmount: true, currency: true,
          guest: { select: { firstName: true, lastName: true, email: true, phone: true } },
        },
        orderBy: { checkInDate: 'asc' },
        take: 200,
      }),
      prisma.reservation.aggregate({ where, _sum: { balanceAmount: true }, _count: true }),
    ]);
    res.json({ report: { reservations: outstanding, totalOutstanding: Number(total._sum.balanceAmount || 0), count: total._count } });
  },

  async getBookingSourceReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const [sources, ota] = await Promise.all([
      prisma.reservation.groupBy({
        by: ['source'],
        where: { createdAt: { gte: start, lt: endExclusive }, status: { not: 'CANCELLED' } },
        _count: true,
        _sum: { total: true },
      }),
      prisma.oTAReservation.groupBy({
        by: ['otaAccountId'],
        where: { createdAt: { gte: start, lt: endExclusive } },
        _count: true,
        _sum: { totalAmount: true, commission: true },
      }),
    ]);
    const accounts = await prisma.oTAAccount.findMany({ where: { id: { in: ota.map(o => o.otaAccountId) } }, select: { id: true, name: true, provider: true } });
    res.json({
      report: {
        sources: sources.map(s => ({ source: s.source, count: s._count, revenue: Number(s._sum.total || 0) })).sort((a, b) => b.revenue - a.revenue),
        ota: ota.map(o => ({
          account: accounts.find(a => a.id === o.otaAccountId)?.name ?? 'OTA',
          provider: accounts.find(a => a.id === o.otaAccountId)?.provider,
          count: o._count,
          revenue: Number(o._sum.totalAmount || 0),
          commission: Number(o._sum.commission || 0),
        })),
      },
    });
  },

  async getGuestReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const [total, byClassification, byNationality, topSpenders, newGuests, repeat] = await Promise.all([
      prisma.guest.count(),
      prisma.guest.groupBy({ by: ['classification'], _count: true }),
      prisma.guest.groupBy({ by: ['country'], _count: true, orderBy: { _count: { country: 'desc' } }, take: 8 }),
      prisma.guest.findMany({
        where: { totalSpent: { gt: 0 } },
        select: { id: true, firstName: true, lastName: true, email: true, classification: true, totalSpent: true, totalStays: true, lastStayAt: true },
        orderBy: { totalSpent: 'desc' },
        take: 10,
      }),
      prisma.guest.count({ where: { createdAt: { gte: start, lt: endExclusive } } }),
      prisma.guest.count({ where: { totalStays: { gte: 2 } } }),
    ]);
    const stayed = await prisma.guest.count({ where: { totalStays: { gte: 1 } } });
    res.json({
      report: {
        total,
        newGuests,
        repeatGuestRate: stayed > 0 ? round2((repeat / stayed) * 100) : 0,
        byClassification: byClassification.map(c => ({ classification: c.classification, count: c._count })),
        byCountry: byNationality.map(c => ({ country: c.country, count: c._count })),
        topSpenders,
      },
    });
  },

  async getHousekeepingReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const where: Prisma.HousekeepingTaskWhereInput = { createdAt: { gte: start, lt: endExclusive } };
    const tasks = await prisma.housekeepingTask.findMany({
      where,
      select: { status: true, startedAt: true, completedAt: true, inspectionPassed: true, assignedTo: { select: { id: true, firstName: true, lastName: true } } },
    });

    const byStatus: Record<string, number> = {};
    const byStaff: Record<string, { name: string; completed: number; minutes: number }> = {};
    let minutes = 0; let timed = 0; let inspected = 0; let passed = 0;
    for (const t of tasks) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      if (t.inspectionPassed != null) { inspected++; if (t.inspectionPassed) passed++; }
      if (t.startedAt && t.completedAt) {
        const m = (t.completedAt.getTime() - t.startedAt.getTime()) / 60000;
        minutes += m; timed++;
        if (t.assignedTo) {
          byStaff[t.assignedTo.id] ??= { name: `${t.assignedTo.firstName} ${t.assignedTo.lastName}`, completed: 0, minutes: 0 };
          byStaff[t.assignedTo.id].completed++;
          byStaff[t.assignedTo.id].minutes += m;
        }
      }
    }
    res.json({
      report: {
        total: tasks.length,
        byStatus,
        averageCleanMinutes: timed > 0 ? round2(minutes / timed) : null,
        inspectionPassRate: inspected > 0 ? round2((passed / inspected) * 100) : null,
        staff: Object.values(byStaff).map(s => ({ name: s.name, completed: s.completed, averageMinutes: round2(s.minutes / s.completed) })).sort((a, b) => b.completed - a.completed),
      },
    });
  },

  async getMaintenanceReport(req: AuthenticatedRequest, res: Response) {
    const { start, endExclusive } = parseRange(req);
    const where: Prisma.MaintenanceTaskWhereInput = { createdAt: { gte: start, lt: endExclusive } };
    const [total, byStatus, byPriority, byCategory, cost, open] = await Promise.all([
      prisma.maintenanceTask.count({ where }),
      prisma.maintenanceTask.groupBy({ by: ['status'], where, _count: true }),
      prisma.maintenanceTask.groupBy({ by: ['priority'], where, _count: true }),
      prisma.maintenanceTask.groupBy({ by: ['category'], where, _count: true, _sum: { actualCost: true } }),
      prisma.maintenanceTask.aggregate({ where, _sum: { actualCost: true, estimatedCost: true } }),
      prisma.maintenanceTask.count({ where: { status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS'] } } }),
    ]);
    res.json({
      report: {
        total,
        openNow: open,
        byStatus: Object.fromEntries(byStatus.map(s => [s.status, s._count])),
        byPriority: Object.fromEntries(byPriority.map(p => [p.priority, p._count])),
        byCategory: byCategory.map(c => ({ category: c.category, count: c._count, cost: Number(c._sum.actualCost || 0) })).sort((a, b) => b.count - a.count),
        actualCost: Number(cost._sum.actualCost || 0),
        estimatedCost: Number(cost._sum.estimatedCost || 0),
      },
    });
  },

  async getInventoryReport(_req: AuthenticatedRequest, res: Response) {
    const items = await prisma.inventoryItem.findMany({
      where: { isActive: true },
      select: { id: true, name: true, sku: true, unit: true, currentStock: true, reorderPoint: true, minStock: true, costPrice: true, category: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    const low = items.filter(i => Number(i.currentStock) <= Number(i.reorderPoint));
    res.json({
      report: {
        totalItems: items.length,
        stockValue: round2(items.reduce((s, i) => s + Number(i.currentStock) * Number(i.costPrice), 0)),
        lowStockCount: low.length,
        outOfStockCount: items.filter(i => Number(i.currentStock) <= 0).length,
        lowStock: low,
      },
    });
  },
};
