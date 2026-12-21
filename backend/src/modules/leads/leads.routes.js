import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import * as leadsService from './leads.service.js';

const router = Router();
router.use(authenticate, requireTenant);

function resolveConfigScope(req) {
  const isSuper = req.user?.role === 'superadmin';
  const scope = req.query?.scope || req.body?.scope;
  const bizParam = req.query?.businessId ?? req.body?.businessId;
  if (isSuper && scope === 'defaults') return 0;
  if (isSuper && bizParam !== undefined && bizParam !== '') return Number(bizParam);
  return req.businessId;
}

const configSchema = {
  body: z.object({
    config_type: z.enum(['status', 'source', 'keyword']),
    name: z.string().min(1).max(120),
    color: z.string().max(30).optional(),
    sort_order: z.union([z.number(), z.string()]).optional().nullable(),
    scope: z.string().optional(),
    businessId: z.union([z.number(), z.string()]).optional().nullable()
  })
};

router.get('/config', async (req, res, next) => {
  try {
    const scopeBiz = resolveConfigScope(req);
    const data = await leadsService.getLeadConfigs(scopeBiz);
    res.json({ success: true, data, scopeBusinessId: scopeBiz });
  } catch (err) {
    next(err);
  }
});

router.post('/config', validate(configSchema), async (req, res, next) => {
  try {
    const scopeBiz = resolveConfigScope(req);
    const created = await leadsService.createLeadConfig(scopeBiz, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.put('/config/:configId', async (req, res, next) => {
  try {
    const scopeBiz = resolveConfigScope(req);
    const updated = await leadsService.updateLeadConfig(scopeBiz, req.params.configId, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Config item not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/config/:configId', async (req, res, next) => {
  try {
    const scopeBiz = resolveConfigScope(req);
    const result = await leadsService.deleteLeadConfig(scopeBiz, req.params.configId);
    if (!result.found) return res.status(404).json({ success: false, message: 'Config item not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

const createLeadSchema = {
  body: z.object({
    name: z.string().max(150).optional(),
    phone: z.string().min(4).max(40),
    email: z.string().max(180).optional().nullable(),
    status: z.string().max(60).optional(),
    source: z.string().max(60).optional(),
    campaign_name: z.string().max(150).optional().nullable(),
    assigned_to: z.union([z.number(), z.string()]).optional().nullable(),
    state: z.string().max(100).optional().nullable(),
    district: z.string().max(100).optional().nullable(),
    company: z.string().max(150).optional().nullable(),
    dl_number: z.string().max(100).optional().nullable(),
    gst_number: z.string().max(60).optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
    next_followup_at: z.string().optional().nullable()
  })
};

router.get('/', async (req, res, next) => {
  try {
    const data = await leadsService.listLeads(req.businessId, req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createLeadSchema), async (req, res, next) => {
  try {
    const created = await leadsService.createLead(req.businessId, req.user, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const data = await leadsService.getLeadById(req.businessId, req.params.id);
    if (!data) return res.status(404).json({ success: false, message: 'Lead not found' });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const updated = await leadsService.updateLead(req.businessId, req.params.id, req.user, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Lead not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/followups', async (req, res, next) => {
  try {
    const updated = await leadsService.addFollowup(req.businessId, req.params.id, req.user, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Lead not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await leadsService.deleteLead(req.businessId, req.params.id);
    if (!ok) return res.status(404).json({ success: false, message: 'Lead not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
