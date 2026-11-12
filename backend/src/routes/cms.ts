import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { cmsController } from '../controllers/cmsController';
import { authMiddleware, requirePermission, AuthenticatedRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';

const router = Router();

router.post('/content',
  authMiddleware,
  requirePermission('cms', 'CREATE'),
  [
    body('propertyId').optional().isUUID(),
    body('type').isIn(['PAGE', 'BANNER', 'ROOM_DESCRIPTION', 'AMENITY', 'GALLERY', 'PROMOTION', 'PACKAGE', 'TESTIMONIAL', 'FAQ', 'POLICY', 'CONTACT', 'SEO']),
    body('slug').optional().trim(),
    body('title').trim().notEmpty(),
    body('content').isObject(),
    body('seoTitle').optional().trim(),
    body('seoDescription').optional().trim(),
    body('seoKeywords').optional().trim(),
  ],
  validateRequest,
  cmsController.createContent
);

router.get('/content',
  authMiddleware,
  requirePermission('cms', 'VIEW'),
  [
    query('propertyId').optional().isUUID(),
    query('type').optional().isIn(['PAGE', 'BANNER', 'ROOM_DESCRIPTION', 'AMENITY', 'GALLERY', 'PROMOTION', 'PACKAGE', 'TESTIMONIAL', 'FAQ', 'POLICY', 'CONTACT', 'SEO']),
    query('isPublished').optional().isBoolean(),
  ],
  validateRequest,
  cmsController.listContent
);

router.get('/content/:id',
  authMiddleware,
  requirePermission('cms', 'VIEW'),
  [param('id').isUUID()],
  validateRequest,
  cmsController.getContent
);

router.put('/content/:id',
  authMiddleware,
  requirePermission('cms', 'EDIT'),
  [
    param('id').isUUID(),
    body('title').optional().trim().notEmpty(),
    body('content').optional().isObject(),
    body('seoTitle').optional().trim(),
    body('seoDescription').optional().trim(),
    body('seoKeywords').optional().trim(),
    body('isPublished').optional().isBoolean(),
  ],
  validateRequest,
  cmsController.updateContent
);

router.post('/content/:id/publish',
  authMiddleware,
  requirePermission('cms', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  cmsController.publishContent
);

router.post('/content/:id/unpublish',
  authMiddleware,
  requirePermission('cms', 'EDIT'),
  [param('id').isUUID()],
  validateRequest,
  cmsController.unpublishContent
);

router.delete('/content/:id',
  authMiddleware,
  requirePermission('cms', 'DELETE'),
  [param('id').isUUID()],
  validateRequest,
  cmsController.deleteContent
);

router.get('/public/:propertyId/:type/:slug',
  cmsController.getPublicContent
);

router.get('/public/:propertyId/:type',
  cmsController.listPublicContent
);

export const cmsRoutes = router;