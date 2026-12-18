import { Router } from 'express';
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

const createSchema = {
  body: z.object({
    name: z.string().min(1).max(100),
    purpose: z.string().max(500).optional().default(''),
    templateType: z.enum(['blank', 'product_enquiry', 'product_catalogue', 'lead_qualification', 'feedback_survey', 'support_menu']).default('blank'),
    whatsappAccountId: z.number().int().positive().nullable().optional()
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

router.post('/:id/validate', async (req, res, next) => {
  try {
    const item = await automationsService.getAutomationById(req.businessId, req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Automation not found' });
    const config = req.body?.draft_config || item.draft_config;
    const validation = validateAutomationConfig(config);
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
