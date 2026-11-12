import { Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const guestController = {
  async create(req: AuthenticatedRequest, res: Response) {
    const { firstName, lastName, email, phone, address, city, country, postalCode, dateOfBirth, nationality, classification, vipNotes, preferences, marketingConsent } = req.body;

    const existing = await prisma.guest.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });
    if (existing) {
      throw new AppError('Guest with this email already exists', 409);
    }

    const guest = await prisma.guest.create({
      data: {
        firstName,
        lastName,
        email,
        phone,
        address,
        city,
        country: country || 'Philippines',
        postalCode,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        nationality,
        classification: classification || 'REGULAR',
        vipNotes,
        preferences,
        marketingConsent: marketingConsent || false,
      },
    });

    res.status(201).json({ guest });
  },

  async list(req: AuthenticatedRequest, res: Response) {
    const { page = 1, limit = 20, search, classification } = req.query;

    const where: any = {};
    if (search) {
      where.OR = [
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName: { contains: search as string, mode: 'insensitive' } },
        { email: { contains: search as string, mode: 'insensitive' } },
        { phone: { contains: search as string, mode: 'insensitive' } },
      ];
    }
    if (classification) where.classification = classification;

    const [guests, total] = await Promise.all([
      prisma.guest.findMany({
        where,
        include: {
          _count: { select: { primaryReservations: true, documents: true, notes: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      prisma.guest.count({ where }),
    ]);

    res.json({
      guests,
      pagination: { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) },
    });
  },

  async getById(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const guest = await prisma.guest.findUnique({
      where: { id },
      include: {
        documents: true,
        primaryReservations: {
          include: { roomAssignments: { include: { room: { select: { number: true, roomType: { select: { name: true } } } } } } },
          orderBy: { checkInDate: 'desc' },
          take: 50,
        },
        notes: { include: { user: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' } },
        communications: { include: { user: { select: { firstName: true, lastName: true } } }, orderBy: { sentAt: 'desc' } },
        reviews: { include: { property: { select: { name: true } } } },
      },
    });

    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    res.json({ guest });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { firstName, lastName, email, phone, address, city, country, postalCode, dateOfBirth, nationality, classification, vipNotes, preferences, marketingConsent } = req.body;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    if (email && email !== guest.email) {
      const existing = await prisma.guest.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, id: { not: id } } });
      if (existing) {
        throw new AppError('Email already in use', 409);
      }
    }

    const updated = await prisma.guest.update({
      where: { id },
      data: {
        firstName,
        lastName,
        email,
        phone,
        address,
        city,
        country,
        postalCode,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        nationality,
        classification,
        vipNotes,
        preferences,
        marketingConsent,
      },
    });

    res.json({ guest: updated });
  },

  async addDocument(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { type, number, expiryDate, frontImage, backImage } = req.body;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    const document = await prisma.guestDocument.create({
      data: {
        guestId: id,
        type,
        number,
        expiryDate: expiryDate ? new Date(expiryDate) : null,
        frontImage,
        backImage,
      },
    });

    res.status(201).json({ document });
  },

  async removeDocument(req: AuthenticatedRequest, res: Response) {
    const { id, docId } = req.params;

    const document = await prisma.guestDocument.findUnique({ where: { id: docId } });
    if (!document || document.guestId !== id) {
      throw new AppError('Document not found', 404);
    }

    await prisma.guestDocument.delete({ where: { id: docId } });

    res.json({ message: 'Document removed' });
  },

  async addNote(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { content, isPrivate } = req.body;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    const note = await prisma.guestNote.create({
      data: { guestId: id, userId: req.user!.id, content, isPrivate: isPrivate || false },
      include: { user: { select: { firstName: true, lastName: true } } },
    });

    res.status(201).json({ note });
  },

  async addCommunication(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { type, subject, content, direction } = req.body;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    const communication = await prisma.guestCommunication.create({
      data: { guestId: id, userId: req.user!.id, type, subject, content, direction },
    });

    res.status(201).json({ communication });
  },

  async getHistory(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    const [reservations, inquiries, quotations, reviews] = await Promise.all([
      prisma.reservation.findMany({ where: { guestId: id }, include: { property: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.inquiry.findMany({ where: { guestId: id }, include: { property: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.quotation.findMany({ where: { guestId: id }, include: { property: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.review.findMany({ where: { guestId: id }, include: { property: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
    ]);

    res.json({ history: { reservations, inquiries, quotations, reviews } });
  },

  async delete(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const guest = await prisma.guest.findUnique({ where: { id } });
    if (!guest) {
      throw new AppError('Guest not found', 404);
    }

    const stays = await prisma.reservation.count({ where: { guestId: id } });
    if (stays > 0) {
      throw new AppError(`This guest has ${stays} reservation(s) on record and cannot be deleted. Update their profile instead.`, 400);
    }

    await prisma.guest.delete({ where: { id } });

    res.json({ message: 'Guest deleted' });
  },
};