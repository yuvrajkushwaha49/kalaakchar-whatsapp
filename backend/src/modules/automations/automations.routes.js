import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import * as automationsService from './automations.service.js';
import { STARTING_TEMPLATES, RESERVED_KEYWORDS } from './automationTemplates.js';
import { validateAutomationConfig } from './automationValidation.service.js';
import { processInboundAutomation } from './automationEngine.service.js';

const router = Router();

router.use(authenticate, requireTenant);

// Media upload storage for Automation Image / Video / Document steps
const AUTO_MEDIA_DIR = path.resolve(process.cwd(), 'uploads', 'automations');
if (!fs.existsSync(AUTO_MEDIA_DIR)) {
  fs.mkdirSync(AUTO_MEDIA_DIR, { recursive: true });
}

const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, AUTO_MEDIA_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `t_${req.businessId}_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`);
  }
});

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 16 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.3gp', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExts.includes(ext)) {
      const err = new Error(`Unsupported file type (${ext}). Allowed: JPG, PNG, WEBP, MP4, PDF, DOC, XLS.`);
      err.statusCode = 400;
      return cb(err, false);
    }
    cb(null, true);
  }
});

// Upload media from local PC to server for Automation steps
router.post('/upload-media', requireRole(['owner', 'admin', 'marketer']), mediaUpload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No media file provided.' });
  }
  const baseUrl = (process.env.BACKEND_URL || process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const relPath = `/uploads/automations/${req.file.filename}`;
  res.status(201).json({
    success: true,
    data: {
      filename: req.file.filename,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
      path: relPath,
      url: `${baseUrl}${relPath}`
    }
  });
});

// List server-uploaded media files for this tenant
router.get('/media', (req, res) => {
  const prefix = `t_${req.businessId}_`;
  const baseUrl = (process.env.BACKEND_URL || process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const files = fs.existsSync(AUTO_MEDIA_DIR)
    ? fs.readdirSync(AUTO_MEDIA_DIR)
        .filter(f => f.startsWith(prefix))
        .map(f => ({
          filename: f,
          path: `/uploads/automations/${f}`,
          url: `${baseUrl}/uploads/automations/${f}`
        }))
        .reverse()
    : [];
  res.json({ success: true, data: files });
});

const createSchema = {
  body: z.object({
    name: z.string().min(1).max(100),
    purpose: z.string().max(500).optional().default(''),
    templateType: z.enum(['blank', 'product_enquiry', 'product_catalogue', 'lead_qualification', 'feedback_survey', 'support_menu']).default('blank'),
    whatsappAccountId: z.number().int().positive().nullable().optional(),
    buttonSetId: z.number().int().positive().nullable().optional(),
    buttonIds: z.array(z.string()).optional()
  })
};

const updateSchema = {
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    purpose: z.string().max(500).optional(),
    whatsappAccountId: z.number().int().positive().nullable().optional(),
    draft_config: z.record(z.any()).optional()
  })
};

const productSchema = {
  body: z.object({
    name: z.string().min(1).max(150),
    sku: z.string().max(80).optional(),
    price: z.number().nonnegative().default(0),
    currency: z.string().max(10).default('INR'),
    description: z.string().max(1000).optional(),
    image_url: z.string().max(500).optional(),
    product_url: z.string().max(500).optional()
  })
};

// Metadata: Templates & Reserved Keywords
router.get('/meta/templates', (req, res) => {
  res.json({
    success: true,
    data: {
      templates: Object.values(STARTING_TEMPLATES),
      reservedKeywords: RESERVED_KEYWORDS
    }
  });
});

// Product Library
router.get('/products', async (req, res, next) => {
  try {
    const products = await automationsService.listProducts(req.businessId);
    res.json({ success: true, data: products });
  } catch (err) {
    next(err);
  }
});

router.post('/products', requireRole(['owner', 'admin', 'marketer']), validate(productSchema), async (req, res, next) => {
  try {
    const prod = await automationsService.createProduct(req.businessId, req.body);
    res.status(201).json({ success: true, data: prod });
  } catch (err) {
    next(err);
  }
});

router.get('/products/:productId', async (req, res, next) => {
  try {
    const prod = await automationsService.getProductById(req.businessId, req.params.productId);
    if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: prod });
  } catch (err) {
    next(err);
  }
});

router.put('/products/:productId', requireRole(['owner', 'admin', 'marketer']), validate(productSchema), async (req, res, next) => {
  try {
    const updated = await automationsService.updateProduct(req.businessId, req.params.productId, req.body);
    if (!updated) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/products/:productId', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const ok = await automationsService.deleteProduct(req.businessId, req.params.productId);
    if (!ok) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Callbacks list across tenant (for Lead Manager / Inbox visibility)
router.get('/callbacks', async (req, res, next) => {
  try {
    const callbacks = await automationsService.listCallbacks(req.businessId);
    res.json({ success: true, data: callbacks });
  } catch (err) {
    next(err);
  }
});

// Automations CRUD
router.get('/', async (req, res, next) => {
  try {
    const list = await automationsService.listAutomations(req.businessId, req.query.search || '');
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['owner', 'admin', 'marketer']), validate(createSchema), async (req, res, next) => {
  try {
    const created = await automationsService.createAutomation(req.businessId, req.user.id, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const item = await automationsService.getAutomationById(req.businessId, req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Automation not found' });
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole(['owner', 'admin', 'marketer']), validate(updateSchema), async (req, res, next) => {
  try {
    const updated = await automationsService.updateAutomation(req.businessId, req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const deleted = await automationsService.deleteAutomation(req.businessId, req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Automation not found' });
    res.json({ success: true, message: 'Automation deleted' });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/duplicate', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const copy = await automationsService.duplicateAutomation(req.businessId, req.user.id, req.params.id);
    res.status(201).json({ success: true, data: copy });
  } catch (err) {
    next(err);
  }
});

const checkKeywordsSchema = {
  body: z.object({
    keywords: z.array(z.string().min(1)).min(1).max(20)
  })
};

router.post('/:id/check-keywords', validate(checkKeywordsSchema), async (req, res, next) => {
  try {
    const item = await automationsService.getAutomationById(req.businessId, req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Automation not found' });
    const result = await automationsService.checkKeywordConflicts(
      req.businessId,
      req.params.id,
      req.body.keywords,
      item.whatsapp_account_id
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/validate', async (req, res, next) => {
  try {
    const item = await automationsService.getAutomationById(req.businessId, req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Automation not found' });
    const config = req.body?.draft_config || item.draft_config;
    const validation = validateAutomationConfig(config);

    // Check cross-automation keyword conflicts within the same tenant/channel
    const kws = Array.isArray(config?.triggers?.keywords) ? config.triggers.keywords : [];
    if (kws.length > 0) {
      const { conflicts } = await automationsService.checkKeywordConflicts(
        req.businessId,
        req.params.id,
        kws,
        item.whatsapp_account_id
      );
      if (conflicts.length > 0) {
        const hasPublishedConflict = conflicts.some(c => c.status === 'published');
        const details = conflicts.map(c => `"${c.keyword}" (${c.automationName})`).join(', ');
        validation.checks.push({
          key: 'keyword_conflicts',
          label: 'No keyword conflicts with other automations',
          status: hasPublishedConflict ? 'error' : 'warning',
          message: `Already used in other automation(s): ${details}`
        });
        if (hasPublishedConflict) {
          validation.valid = false;
        }
      }
    }

    res.json({ success: true, data: validation });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/publish', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const result = await automationsService.publishAutomation(req.businessId, req.user.id, req.params.id);
    res.json({ success: true, data: result });
  } catch (err) {
    if (err.code === 'AUTOMATION_VALIDATION_FAILED') {
      return res.status(400).json({ success: false, message: err.message, validation: err.validation });
    }
    next(err);
  }
});

router.post('/:id/pause', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const updated = await automationsService.pauseAutomation(req.businessId, req.params.id);
    if (!updated) return res.status(404).json({ success: false, message: 'Automation not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/results', async (req, res, next) => {
  try {
    const stats = await automationsService.getAutomationResults(req.businessId, req.params.id);
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/conversations', async (req, res, next) => {
  try {
    const list = await automationsService.getAutomationConversations(req.businessId, req.params.id, req.query.search || '');
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/versions', async (req, res, next) => {
  try {
    const versions = await automationsService.getAutomationVersions(req.businessId, req.params.id);
    res.json({ success: true, data: versions });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/test', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const result = await processInboundAutomation({
      businessId: req.businessId,
      whatsappAccountId: req.body.whatsappAccountId || null,
      conversationId: null,
      contactId: null,
      customerPhone: req.body.customerPhone || '+919999999999',
      customerName: req.body.customerName || 'Test Customer',
      inboundText: req.body.message || '',
      buttonReplyId: req.body.buttonReplyId || null,
      buttonReplyTitle: req.body.buttonReplyTitle || null
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
