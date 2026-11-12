import { Request, Response } from 'express';
import { prisma } from '../utils/prisma';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const cmsController = {
  async createContent(req: AuthenticatedRequest, res: Response) {
    const { propertyId, type, slug, title, content, seoTitle, seoDescription, seoKeywords } = req.body;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) {
      throw new AppError('Property not found', 404);
    }

    const existing = await prisma.websiteContent.findFirst({ where: { propertyId, type, slug } });
    if (existing) {
      throw new AppError('Content with this slug already exists', 409);
    }

    const cmsContent = await prisma.websiteContent.create({
      data: { propertyId, type, slug, title, content, seoTitle, seoDescription, seoKeywords },
    });

    res.status(201).json({ content: cmsContent });
  },

  async listContent(req: AuthenticatedRequest, res: Response) {
    const { propertyId, type, isPublished } = req.query;

    const where: any = { propertyId: propertyId as string };
    if (type) where.type = type;
    if (isPublished !== undefined) where.isPublished = isPublished === 'true';

    const content = await prisma.websiteContent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    res.json({ content });
  },

  async getContent(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const content = await prisma.websiteContent.findUnique({ where: { id } });
    if (!content) {
      throw new AppError('Content not found', 404);
    }

    res.json({ content });
  },

  async updateContent(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;
    const { title, content, seoTitle, seoDescription, seoKeywords, isPublished } = req.body;

    const cmsContent = await prisma.websiteContent.findUnique({ where: { id } });
    if (!cmsContent) {
      throw new AppError('Content not found', 404);
    }

    const updateData: any = {};
    if (title) updateData.title = title;
    if (content) updateData.content = content;
    if (seoTitle !== undefined) updateData.seoTitle = seoTitle;
    if (seoDescription !== undefined) updateData.seoDescription = seoDescription;
    if (seoKeywords !== undefined) updateData.seoKeywords = seoKeywords;
    if (isPublished !== undefined) {
      updateData.isPublished = isPublished;
      updateData.publishedAt = isPublished ? new Date() : null;
    }

    const updated = await prisma.websiteContent.update({
      where: { id },
      data: updateData,
    });

    res.json({ content: updated });
  },

  async publishContent(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const content = await prisma.websiteContent.findUnique({ where: { id } });
    if (!content) {
      throw new AppError('Content not found', 404);
    }

    const updated = await prisma.websiteContent.update({
      where: { id },
      data: { isPublished: true, publishedAt: new Date() },
    });

    res.json({ content: updated });
  },

  async unpublishContent(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const content = await prisma.websiteContent.findUnique({ where: { id } });
    if (!content) {
      throw new AppError('Content not found', 404);
    }

    const updated = await prisma.websiteContent.update({
      where: { id },
      data: { isPublished: false, publishedAt: null },
    });

    res.json({ content: updated });
  },

  async deleteContent(req: AuthenticatedRequest, res: Response) {
    const { id } = req.params;

    const content = await prisma.websiteContent.findUnique({ where: { id } });
    if (!content) {
      throw new AppError('Content not found', 404);
    }

    await prisma.websiteContent.delete({ where: { id } });

    res.json({ message: 'Content deleted' });
  },

  async getPublicContent(req: Request, res: Response) {
    const { propertyId, type, slug } = req.params;

    const content = await prisma.websiteContent.findFirst({
      where: { propertyId, type, slug, isPublished: true },
    });

    if (!content) {
      throw new AppError('Content not found', 404);
    }

    res.json({ content });
  },

  async listPublicContent(req: Request, res: Response) {
    const { propertyId, type } = req.params;

    const content = await prisma.websiteContent.findMany({
      where: { propertyId, type, isPublished: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ content });
  },
};