import { Request, Response } from 'express';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { config } from '../config';
import { emitToProperty } from '../services/socket';
import { sendEmail } from '../services/email';
import { io } from '../index';
import { generateReference, round2 } from '../services/property';
import { recalcFolio } from '../services/folio';

const paymentInclude = {
  reservation: {
    select: {
      id: true, reference: true, propertyId: true, total: true, paidAmount: true, balanceAmount: true, currency: true, status: true,
      guest: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
  },
  refunds: { orderBy: { createdAt: 'desc' as const } },
} satisfies Prisma.PaymentInclude;

async function notifyPaymentReceived(paymentId: string) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!payment?.reservation.guest) return;
  await sendEmail({
    to: payment.reservation.guest.email,
    subject: `Payment received – ${payment.reservation.reference}`,
    template: 'payment-received',
    data: {
      guestName: payment.reservation.guest.firstName,
      currency: payment.currency,
      amount: Number(payment.amount).toLocaleString(),
      reservationReference: payment.reservation.reference,
      paymentReference: payment.reference,
    },
  });
}

/** Completes a payment and re-derives the reservation folio, atomically. */
async function completePayment(id: string, extra: Prisma.PaymentUpdateInput = {}) {
  return prisma.$transaction(async tx => {
    const payment = await tx.payment.update({
      where: { id },
      data: { status: 'COMPLETED', processedAt: new Date(), ...extra },
    });
    await recalcFolio(tx, payment.reservationId);
    return payment;
  });
}

export const paymentController = {
  /**
   * Records a payment against a reservation. Offline methods (cash, card terminal,
   * bank transfer, e-wallet with reference) are completed immediately; ONLINE
   * payments start PENDING until the gateway webhook confirms them.
   */
  async create(req: AuthenticatedRequest, res: Response) {
    const { reservationId, amount, method, type, description, gatewayRef } = req.body;

    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new AppError('Reservation not found', 404);
    if (['CANCELLED', 'NO_SHOW'].includes(reservation.status) && type !== 'ADDITIONAL_CHARGES') {
      throw new AppError('Payments cannot be taken on a cancelled reservation', 400);
    }

    const value = round2(Number(amount));
    if (!(value > 0)) throw new AppError('Amount must be greater than zero', 400);
    const balance = Number(reservation.balanceAmount);
    if (type !== 'ADDITIONAL_CHARGES' && value > balance + 0.009) {
      throw new AppError(`Amount exceeds the outstanding balance of ${reservation.currency} ${balance.toLocaleString()}`, 400);
    }

    const isOffline = method !== 'ONLINE';
    const payment = await prisma.$transaction(async tx => {
      if (type === 'ADDITIONAL_CHARGES') {
        // Incidentals (minibar, spa, F&B) increase the folio total before being paid.
        await tx.reservation.update({ where: { id: reservationId }, data: { total: { increment: value }, subtotal: { increment: value } } });
      }
      const created = await tx.payment.create({
        data: {
          reference: generateReference('PAY'),
          reservationId,
          amount: value,
          currency: reservation.currency,
          method,
          type,
          gatewayRef,
          status: isOffline ? 'COMPLETED' : 'PENDING',
          description,
          processedAt: isOffline ? new Date() : null,
        },
      });
      await recalcFolio(tx, reservationId);
      return created;
    });

    if (isOffline) await notifyPaymentReceived(payment.id);
    emitToProperty(io, reservation.propertyId, 'payment:created', { id: payment.id, reservationId });

    const full = await prisma.payment.findUnique({ where: { id: payment.id }, include: paymentInclude });
    res.status(201).json({ payment: full });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, reservationId, status, method, type, search, startDate, endDate } = req.query;

    const where: Prisma.PaymentWhereInput = {};
    if (reservationId) where.reservationId = String(reservationId);
    if (status) where.status = status as any;
    if (method) where.method = method as any;
    if (type) where.type = type as any;
    if (search) {
      const s = String(search);
      where.OR = [
        { reference: { contains: s, mode: 'insensitive' } },
        { gatewayRef: { contains: s, mode: 'insensitive' } },
        { reservation: { reference: { contains: s, mode: 'insensitive' } } },
        { reservation: { guest: { lastName: { contains: s, mode: 'insensitive' } } } },
        { reservation: { guest: { firstName: { contains: s, mode: 'insensitive' } } } },
      ];
    }
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(String(startDate));
      if (endDate) where.createdAt.lte = new Date(`${String(endDate).slice(0, 10)}T23:59:59.999Z`);
    }

    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.payment.count({ where }),
    ]);

    res.json({
      payments,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.max(1, Math.ceil(total / Number(limit))) },
    });
  },

  async getStats(req: AuthenticatedRequest, res: Response) {
    const { startDate, endDate } = req.query;
    const range: Prisma.DateTimeFilter = {};
    if (startDate) range.gte = new Date(String(startDate));
    if (endDate) range.lte = new Date(`${String(endDate).slice(0, 10)}T23:59:59.999Z`);
    const dated = startDate || endDate ? { createdAt: range } : {};

    const collected: Prisma.PaymentWhereInput = { ...dated, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, type: { not: 'REFUND' } };

    const [total, byMethod, byType, pending, failed, refunds, outstanding] = await Promise.all([
      prisma.payment.aggregate({ where: collected, _sum: { amount: true }, _count: true }),
      prisma.payment.groupBy({ by: ['method'], where: collected, _sum: { amount: true }, _count: true }),
      prisma.payment.groupBy({ by: ['type'], where: collected, _sum: { amount: true }, _count: true }),
      prisma.payment.count({ where: { ...dated, status: { in: ['PENDING', 'PROCESSING'] } } }),
      prisma.payment.count({ where: { ...dated, status: 'FAILED' } }),
      prisma.refund.aggregate({ where: { status: 'COMPLETED', ...(startDate || endDate ? { createdAt: range } : {}) }, _sum: { amount: true }, _count: true }),
      prisma.reservation.aggregate({ where: { status: { in: ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'] } }, _sum: { balanceAmount: true } }),
    ]);

    const gross = Number(total._sum.amount || 0);
    const refunded = Number(refunds._sum.amount || 0);
    res.json({
      totalAmount: gross,
      refundedAmount: refunded,
      netAmount: round2(gross - refunded),
      totalCount: total._count,
      refundCount: refunds._count,
      outstandingBalance: Number(outstanding._sum.balanceAmount || 0),
      byMethod: byMethod.map(m => ({ method: m.method, amount: Number(m._sum.amount || 0), count: m._count })),
      byType: byType.map(t => ({ type: t.type, amount: Number(t._sum.amount || 0), count: t._count })),
      pendingCount: pending,
      failedCount: failed,
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, include: paymentInclude });
    if (!payment) throw new AppError('Payment not found', 404);
    res.json({ payment });
  },

  async process(req: AuthenticatedRequest, res: Response) {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
    if (!payment) throw new AppError('Payment not found', 404);
    if (payment.status !== 'PENDING') throw new AppError('Only pending payments can be processed', 400);

    const updated = await prisma.payment.update({ where: { id: payment.id }, data: { status: 'PROCESSING' } });
    res.json({ payment: updated });
  },

  /** Manually confirm a pending/processing payment (e.g. verified bank transfer). */
  async complete(req: AuthenticatedRequest, res: Response) {
    const { gatewayRef } = req.body;
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, include: { reservation: true } });
    if (!payment) throw new AppError('Payment not found', 404);
    if (!['PENDING', 'PROCESSING'].includes(payment.status)) throw new AppError(`Payment is already ${payment.status.toLowerCase()}`, 400);

    await completePayment(payment.id, gatewayRef ? { gatewayRef } : {});
    await notifyPaymentReceived(payment.id);
    emitToProperty(io, payment.reservation.propertyId, 'payment:completed', { id: payment.id });

    res.json({ payment: await prisma.payment.findUnique({ where: { id: payment.id }, include: paymentInclude }) });
  },

  async fail(req: AuthenticatedRequest, res: Response) {
    const { reason } = req.body;
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, include: { reservation: true } });
    if (!payment) throw new AppError('Payment not found', 404);
    if (!['PENDING', 'PROCESSING'].includes(payment.status)) throw new AppError('Only pending payments can be marked as failed', 400);

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED', failureReason: reason, failedAt: new Date() },
      include: paymentInclude,
    });
    emitToProperty(io, payment.reservation.propertyId, 'payment:failed', { id: payment.id });
    res.json({ payment: updated });
  },

  /** Refunds part or all of a completed payment and updates the folio. */
  async refund(req: AuthenticatedRequest, res: Response) {
    const { amount, reason } = req.body;
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id }, include: { refunds: true, reservation: true } });
    if (!payment) throw new AppError('Payment not found', 404);
    if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(payment.status)) throw new AppError('Only completed payments can be refunded', 400);

    const value = round2(Number(amount));
    const already = payment.refunds.filter(r => r.status === 'COMPLETED').reduce((s, r) => s + Number(r.amount), 0);
    const refundable = round2(Number(payment.amount) - already);
    if (!(value > 0)) throw new AppError('Refund amount must be greater than zero', 400);
    if (value > refundable) throw new AppError(`At most ${payment.currency} ${refundable.toLocaleString()} can still be refunded`, 400);

    const refund = await prisma.$transaction(async tx => {
      const r = await tx.refund.create({
        data: { paymentId: payment.id, amount: value, reason, status: 'COMPLETED', processedAt: new Date() },
      });
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: value >= refundable ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          refundedAt: new Date(),
          refundReason: reason,
        },
      });
      await recalcFolio(tx, payment.reservationId);
      return r;
    });

    emitToProperty(io, payment.reservation.propertyId, 'payment:refunded', { id: payment.id });
    res.status(201).json({ refund, payment: await prisma.payment.findUnique({ where: { id: payment.id }, include: paymentInclude }) });
  },

  /**
   * PayMongo webhook. Signature header format: `t=<ts>,te=<test sig>,li=<live sig>`,
   * where sig = HMAC-SHA256(secret, `${t}.${rawBody}`).
   */
  async paymongoWebhook(req: Request & { rawBody?: Buffer }, res: Response) {
    const header = String(req.headers['paymongo-signature'] || '');
    const secret = config.paymongo.webhookSecret;
    if (!header || !secret || !req.rawBody) {
      return res.status(400).json({ error: 'Missing signature' });
    }

    const parts = Object.fromEntries(header.split(',').map(kv => kv.split('=') as [string, string]));
    const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${req.rawBody.toString('utf8')}`).digest('hex');
    const provided = parts.li || parts.te || '';
    const valid = provided.length === expected.length && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
    if (!valid) return res.status(400).json({ error: 'Invalid signature' });

    const eventType: string | undefined = req.body?.data?.attributes?.type;
    const resource = req.body?.data?.attributes?.data;
    const reference: string | undefined = resource?.attributes?.metadata?.reference;

    if (reference) {
      const payment = await prisma.payment.findUnique({ where: { reference } });
      if (payment && ['PENDING', 'PROCESSING'].includes(payment.status)) {
        if (eventType === 'payment.paid') {
          await completePayment(payment.id, { gatewayRef: resource.id, gatewayResponse: resource, gateway: 'PAYMONGO' });
          await notifyPaymentReceived(payment.id);
        } else if (eventType === 'payment.failed') {
          await prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: 'FAILED', gateway: 'PAYMONGO', gatewayRef: resource.id, gatewayResponse: resource,
              failureReason: resource.attributes?.last_payment_error?.failed_message || 'Payment failed', failedAt: new Date(),
            },
          });
        }
      }
    }

    res.json({ received: true });
  },
};
