import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { getPrimaryProperty, round2, toDateOnly, todayDateOnly } from '../services/property';
import { stayNights } from './reportController';

const DAY = 86_400_000;

const stayInclude = {
  guest: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, classification: true } },
  roomAssignments: { include: { room: { select: { id: true, number: true, status: true, roomType: { select: { name: true } } } } } },
} satisfies Prisma.ReservationInclude;

function dayRange(q: unknown) {
  const start = q ? toDateOnly(String(q)) : todayDateOnly();
  return { start, end: new Date(start.getTime() + DAY) };
}

export const dashboardController = {
  /** Front-office snapshot for today plus month-to-date KPIs. */
  async getOverview(_req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const today = todayDateOnly();
    const tomorrow = new Date(today.getTime() + DAY);
    const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const lastMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
    const sameDayLastMonth = new Date(Math.min(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, today.getUTCDate() + 1),
      monthStart.getTime(),
    ));
    const scope = { propertyId: property.id };

    const [
      roomStatus, arrivals, departures, inHouse, newInquiries, openQuotations, pendingPayment,
      collectedMtd, collectedLastMonth, outstanding, hkQueue, maintenanceOpen, recentReservations,
      mtd, lastMonth, forecast,
    ] = await Promise.all([
      prisma.room.groupBy({ by: ['status'], where: { ...scope, isActive: true }, _count: true }),
      prisma.reservation.count({ where: { ...scope, status: { in: ['CONFIRMED', 'PENDING_PAYMENT'] }, checkInDate: { gte: today, lt: tomorrow } } }),
      prisma.reservation.count({ where: { ...scope, status: 'CHECKED_IN', checkOutDate: { lt: tomorrow } } }),
      prisma.reservation.count({ where: { ...scope, status: 'CHECKED_IN' } }),
      prisma.inquiry.count({ where: { ...scope, status: 'NEW' } }),
      prisma.quotation.count({ where: { ...scope, status: { in: ['DRAFT', 'SENT', 'VIEWED'] } } }),
      prisma.reservation.count({ where: { ...scope, status: 'PENDING_PAYMENT' } }),
      prisma.payment.aggregate({ where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, type: { not: 'REFUND' }, processedAt: { gte: monthStart }, reservation: scope }, _sum: { amount: true } }),
      prisma.payment.aggregate({ where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, type: { not: 'REFUND' }, processedAt: { gte: lastMonthStart, lt: sameDayLastMonth }, reservation: scope }, _sum: { amount: true } }),
      prisma.reservation.aggregate({ where: { ...scope, status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] }, balanceAmount: { gt: 0 } }, _sum: { balanceAmount: true }, _count: true }),
      prisma.housekeepingTask.groupBy({ by: ['status'], where: { status: { not: 'READY' }, room: scope }, _count: true }),
      prisma.maintenanceTask.groupBy({ by: ['priority'], where: { status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS'] } }, _count: true }),
      prisma.reservation.findMany({
        where: scope,
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, reference: true, status: true, source: true, checkInDate: true, checkOutDate: true, total: true, currency: true, createdAt: true, guest: { select: { firstName: true, lastName: true } } },
      }),
      stayNights(property.id, monthStart, tomorrow),
      stayNights(property.id, lastMonthStart, sameDayLastMonth),
      stayNights(property.id, today, new Date(today.getTime() + 14 * DAY)),
    ]);

    const statusCounts = Object.fromEntries(roomStatus.map(r => [r.status, r._count]));
    const totalRooms = roomStatus.reduce((s, r) => s + r._count, 0);
    const outOfService = (statusCounts.OUT_OF_ORDER || 0) + (statusCounts.MAINTENANCE || 0);
    const sellable = Math.max(0, totalRooms - outOfService);
    const occupied = statusCounts.OCCUPIED || 0;
    const pct = (a: number, b: number) => (b > 0 ? round2(((a - b) / b) * 100) : null);

    res.json({
      overview: {
        currency: property.currency,
        today: today.toISOString().slice(0, 10),
        rooms: {
          total: totalRooms,
          sellable,
          occupied,
          vacantReady: (statusCounts.AVAILABLE || 0) + (statusCounts.INSPECTED || 0),
          reserved: statusCounts.RESERVED || 0,
          dirty: statusCounts.CLEANING || 0,
          outOfService,
          byStatus: statusCounts,
          occupancyToday: sellable > 0 ? round2((occupied / sellable) * 100) : 0,
        },
        frontDesk: { arrivals, departures, inHouse, pendingPayment },
        sales: { newInquiries, openQuotations },
        finance: {
          collectedMtd: Number(collectedMtd._sum.amount || 0),
          collectedChange: pct(Number(collectedMtd._sum.amount || 0), Number(collectedLastMonth._sum.amount || 0)),
          outstanding: Number(outstanding._sum.balanceAmount || 0),
          outstandingCount: outstanding._count,
        },
        kpis: {
          occupancy: mtd.totals.occupancy,
          adr: mtd.totals.adr,
          revpar: mtd.totals.revpar,
          roomRevenue: mtd.totals.roomRevenue,
          occupancyChange: pct(mtd.totals.occupancy, lastMonth.totals.occupancy),
          adrChange: pct(mtd.totals.adr, lastMonth.totals.adr),
          revparChange: pct(mtd.totals.revpar, lastMonth.totals.revpar),
        },
        housekeeping: Object.fromEntries(hkQueue.map(h => [h.status, h._count])),
        maintenance: Object.fromEntries(maintenanceOpen.map(m => [m.priority, m._count])),
        forecast: forecast.series.map(s => ({ date: s.date, occupancy: s.occupancy, roomsSold: s.roomsSold, roomsAvailable: s.roomsAvailable })),
        recentReservations,
      },
    });
  },

  /** Daily collected revenue and room revenue for charts. */
  async getRevenue(req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const end = req.query.endDate ? toDateOnly(String(req.query.endDate)) : todayDateOnly();
    const start = req.query.startDate ? toDateOnly(String(req.query.startDate)) : new Date(end.getTime() - 29 * DAY);
    const endExclusive = new Date(end.getTime() + DAY);

    const [payments, stats] = await Promise.all([
      prisma.payment.findMany({
        where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, type: { not: 'REFUND' }, processedAt: { gte: start, lt: endExclusive }, reservation: { propertyId: property.id } },
        select: { amount: true, processedAt: true },
      }),
      stayNights(property.id, start, endExclusive),
    ]);

    const collected: Record<string, number> = {};
    for (const p of payments) {
      const k = p.processedAt!.toISOString().slice(0, 10);
      collected[k] = (collected[k] || 0) + Number(p.amount);
    }

    res.json({
      revenue: stats.series.map(s => ({ date: s.date, collected: round2(collected[s.date] || 0), roomRevenue: s.roomRevenue, occupancy: s.occupancy, adr: s.adr })),
      totals: { ...stats.totals, collected: round2(Object.values(collected).reduce((a, b) => a + b, 0)) },
    });
  },

  async getOccupancy(req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const start = req.query.startDate ? toDateOnly(String(req.query.startDate)) : todayDateOnly();
    const end = req.query.endDate ? toDateOnly(String(req.query.endDate)) : new Date(start.getTime() + 13 * DAY);
    const stats = await stayNights(property.id, start, new Date(end.getTime() + DAY));
    res.json({ occupancy: stats.series, totals: stats.totals, byRoomType: stats.byRoomType });
  },

  async getBookingSources(req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const start = req.query.startDate ? toDateOnly(String(req.query.startDate)) : new Date(todayDateOnly().getTime() - 89 * DAY);
    const sources = await prisma.reservation.groupBy({
      by: ['source'],
      where: { propertyId: property.id, createdAt: { gte: start }, status: { not: 'CANCELLED' } },
      _count: true,
      _sum: { total: true },
    });
    res.json({ sources: sources.map(s => ({ source: s.source, count: s._count, revenue: Number(s._sum.total || 0) })).sort((a, b) => b.count - a.count) });
  },

  async getArrivals(req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const { start, end } = dayRange(req.query.date);
    const arrivals = await prisma.reservation.findMany({
      where: { propertyId: property.id, checkInDate: { gte: start, lt: end }, status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] } },
      include: stayInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    });
    res.json({ arrivals });
  },

  async getDepartures(req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const { start, end } = dayRange(req.query.date);
    const isToday = start.getTime() === todayDateOnly().getTime();
    const departures = await prisma.reservation.findMany({
      where: {
        propertyId: property.id,
        OR: [
          { checkOutDate: { gte: start, lt: end }, status: { in: ['CHECKED_IN', 'CHECKED_OUT'] } },
          // Overdue departures still in-house show up on today's list.
          ...(isToday ? [{ checkOutDate: { lt: start }, status: 'CHECKED_IN' as const }] : []),
        ],
      },
      include: stayInclude,
      orderBy: [{ status: 'asc' }, { checkOutDate: 'asc' }],
    });
    res.json({ departures });
  },

  async getInHouse(_req: AuthenticatedRequest, res: Response) {
    const property = await getPrimaryProperty();
    const inHouse = await prisma.reservation.findMany({
      where: { propertyId: property.id, status: 'CHECKED_IN' },
      include: stayInclude,
      orderBy: { checkOutDate: 'asc' },
    });
    res.json({ inHouse });
  },
};
