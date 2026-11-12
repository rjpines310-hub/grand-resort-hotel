import { Prisma, RoomStatus } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AppError } from '../middleware/errorHandler';
import { todayDateOnly, toDateOnly } from './property';

type Db = Prisma.TransactionClient | typeof prisma;

/** Reservation states that hold a room. */
export const ACTIVE_RESERVATION_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] as const;

interface RangeQuery {
  propertyId: string;
  roomTypeId?: string;
  checkIn: Date;
  checkOut: Date;
  excludeReservationId?: string;
}

const READY_FOR_ARRIVAL = ['AVAILABLE', 'INSPECTED', 'RESERVED'];

/** Rooms with no overlapping active assignment or inventory block for the date range. */
export async function findAvailableRooms(db: Db, q: RangeQuery) {
  const checkIn = toDateOnly(q.checkIn);
  const checkOut = toDateOnly(q.checkOut);
  const startsToday = checkIn.getTime() <= todayDateOnly().getTime();

  const rooms = await db.room.findMany({
    where: {
      propertyId: q.propertyId,
      isActive: true,
      ...(q.roomTypeId ? { roomTypeId: q.roomTypeId } : {}),
      status: { notIn: startsToday ? ['OUT_OF_ORDER', 'MAINTENANCE'] : ['OUT_OF_ORDER'] },
    },
    include: {
      roomType: { select: { id: true, name: true, code: true, maxOccupancy: true } },
      assignments: {
        where: {
          checkedOutAt: null,
          reservation: {
            status: { in: [...ACTIVE_RESERVATION_STATUSES] },
            checkInDate: { lt: checkOut },
            checkOutDate: { gt: checkIn },
            ...(q.excludeReservationId ? { id: { not: q.excludeReservationId } } : {}),
          },
        },
        select: { id: true },
      },
      inventoryBlocks: {
        where: { startDate: { lt: checkOut }, endDate: { gt: checkIn } },
        select: { id: true },
      },
    },
    orderBy: { number: 'asc' },
  });

  const free = rooms.filter(r => r.assignments.length === 0 && r.inventoryBlocks.length === 0);
  if (!startsToday) return free;

  // Same-day arrivals get guest-ready rooms first; rooms still being cleaned are the fallback.
  const notReady = (status: string) => (READY_FOR_ARRIVAL.includes(status) ? 0 : 1);
  return [...free].sort((a, b) => notReady(a.status) - notReady(b.status));
}

/** Serialises room allocation so concurrent bookings cannot both take the last room. */
export async function lockInventory(db: Db) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
}

/** Per room type: how many rooms exist and how many are free for the range. */
export async function availabilityByRoomType(propertyId: string, checkIn: Date, checkOut: Date) {
  const [roomTypes, free] = await Promise.all([
    prisma.roomType.findMany({
      where: { propertyId, isActive: true },
      include: { _count: { select: { rooms: { where: { isActive: true } } } } },
      orderBy: [{ sortOrder: 'asc' }, { baseRate: 'asc' }],
    }),
    findAvailableRooms(prisma, { propertyId, checkIn, checkOut }),
  ]);

  return roomTypes.map(rt => ({
    roomTypeId: rt.id,
    totalRooms: rt._count.rooms,
    available: free.filter(r => r.roomTypeId === rt.id).length,
  }));
}

/** Assigns `quantity` free rooms of a type to a reservation, or throws 409. */
export async function allocateRooms(
  db: Db,
  args: { reservationId: string; propertyId: string; roomTypeId: string; checkIn: Date; checkOut: Date; quantity: number; assignedBy?: string; isFirstPrimary?: boolean }
) {
  await lockInventory(db);
  const free = await findAvailableRooms(db, {
    propertyId: args.propertyId,
    roomTypeId: args.roomTypeId,
    checkIn: args.checkIn,
    checkOut: args.checkOut,
    excludeReservationId: args.reservationId,
  });

  if (free.length < args.quantity) {
    const name = free[0]?.roomType.name ?? (await db.roomType.findUnique({ where: { id: args.roomTypeId } }))?.name ?? 'the selected room type';
    throw new AppError(
      free.length === 0
        ? `No ${name} rooms are available for these dates`
        : `Only ${free.length} ${name} room(s) are available for these dates (requested ${args.quantity})`,
      409
    );
  }

  const chosen = free.slice(0, args.quantity);
  for (let i = 0; i < chosen.length; i++) {
    await db.roomAssignment.create({
      data: {
        reservationId: args.reservationId,
        roomId: chosen[i].id,
        assignedBy: args.assignedBy,
        isPrimary: (args.isFirstPrimary ?? true) && i === 0,
      },
    });
  }
  return chosen;
}

/** Throws if a specific room cannot hold the reservation's dates. */
export async function assertRoomFree(db: Db, roomId: string, reservation: { id: string; propertyId: string; checkInDate: Date; checkOutDate: Date }) {
  await lockInventory(db);
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room || !room.isActive) throw new AppError('Room not found', 404);
  if (room.propertyId !== reservation.propertyId) throw new AppError('Room belongs to a different property', 400);

  const free = await findAvailableRooms(db, {
    propertyId: reservation.propertyId,
    roomTypeId: room.roomTypeId,
    checkIn: reservation.checkInDate,
    checkOut: reservation.checkOutDate,
    excludeReservationId: reservation.id,
  });
  if (!free.some(r => r.id === roomId)) {
    if (room.status === 'OUT_OF_ORDER' || room.status === 'MAINTENANCE') {
      throw new AppError(`Room ${room.number} is out of service`, 409);
    }
    throw new AppError(`Room ${room.number} is not available for these dates`, 409);
  }
  return room;
}

/**
 * Re-derives a room's front-desk status from its reservations. Physical states
 * (OCCUPIED, CLEANING, MAINTENANCE, OUT_OF_ORDER) are owned by their workflows
 * and left untouched; only AVAILABLE / INSPECTED / RESERVED are recalculated.
 */
export async function syncRoomStatus(db: Db, roomId: string) {
  const room = await db.room.findUnique({ where: { id: roomId } });
  if (!room) return;
  const managed: RoomStatus[] = ['AVAILABLE', 'INSPECTED', 'RESERVED'];
  if (!managed.includes(room.status)) return;

  const today = todayDateOnly();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const arrivingToday = await db.roomAssignment.count({
    where: {
      roomId,
      checkedOutAt: null,
      reservation: {
        status: { in: ['PENDING_PAYMENT', 'CONFIRMED'] },
        checkInDate: { lt: tomorrow },
        checkOutDate: { gt: today },
      },
    },
  });

  const next: RoomStatus = arrivingToday > 0 ? 'RESERVED' : room.status === 'RESERVED' ? 'AVAILABLE' : room.status;
  if (next !== room.status) {
    await db.room.update({ where: { id: roomId }, data: { status: next } });
  }
}
