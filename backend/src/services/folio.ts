import { Prisma, PaymentStatus } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { getNumericSettings, round2 } from './property';

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Recomputes a reservation's paid amount, balance and payment status from its
 * ledger (completed payments minus completed refunds). A reservation awaiting
 * payment is confirmed automatically once the configured down payment is met,
 * and open invoices are settled once the balance reaches zero.
 */
export async function recalcFolio(db: Db, reservationId: string) {
  const reservation = await db.reservation.findUnique({
    where: { id: reservationId },
    include: {
      payments: { include: { refunds: true } },
    },
  });
  if (!reservation) return null;

  const collected = reservation.payments
    .filter(p => ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.status) && p.type !== 'REFUND')
    .reduce((s, p) => s + Number(p.amount), 0);
  const refunded = reservation.payments
    .flatMap(p => p.refunds)
    .filter(r => r.status === 'COMPLETED')
    .reduce((s, r) => s + Number(r.amount), 0);

  const total = Number(reservation.total);
  const paidAmount = round2(collected - refunded);
  const balanceAmount = round2(Math.max(0, total - paidAmount));

  let paymentStatus: PaymentStatus;
  if (paidAmount <= 0) paymentStatus = refunded > 0 ? 'REFUNDED' : 'PENDING';
  else if (paidAmount >= total) paymentStatus = 'COMPLETED';
  else paymentStatus = refunded > 0 ? 'PARTIALLY_REFUNDED' : 'PARTIAL';

  const data: Prisma.ReservationUpdateInput = { paidAmount, balanceAmount, paymentStatus };

  if (reservation.status === 'PENDING_PAYMENT' && total > 0) {
    const { down_payment_percent } = await getNumericSettings(reservation.propertyId);
    if (paidAmount >= round2(total * down_payment_percent / 100)) {
      data.status = 'CONFIRMED';
      data.confirmedAt = new Date();
    }
  }

  const updated = await db.reservation.update({ where: { id: reservationId }, data });

  if (balanceAmount === 0 && total > 0) {
    await db.invoice.updateMany({
      where: { reservationId, status: { in: ['ISSUED', 'PARTIAL'] } },
      data: { status: 'PAID', paidAt: new Date() },
    });
  }

  return updated;
}

/** Amount still required to reach the down payment threshold. */
export async function requiredDownPayment(reservation: { propertyId: string; total: Prisma.Decimal | number }) {
  const { down_payment_percent } = await getNumericSettings(reservation.propertyId);
  return round2(Number(reservation.total) * down_payment_percent / 100);
}
