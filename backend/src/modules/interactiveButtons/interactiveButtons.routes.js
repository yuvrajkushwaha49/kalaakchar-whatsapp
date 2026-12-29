import { Router } from 'express';
import * as ibService from './interactiveButtons.service.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

// Public CTA Link tracking redirect
router.get('/r/:buttonItemId', async (req, res, next) => {
  try {
    const targetUrl = await ibService.recordCtaRedirectTap(req.params.buttonItemId);
    if (!targetUrl) return res.status(404).send('Link not found');
    res.redirect(302, targetUrl);
  } catch (err) {
    next(err);
  }
});

router.use(authenticate, requireTenant);

router.get('/', async (req, res, next) => {
  try {
    const data = await ibService.listButtonSets(req.businessId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', async (req, res, next) => {
  try {
    const data = await ibService.getInteractiveButtonAnalytics(req.businessId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const data = await ibService.createButtonSet(req.businessId, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const data = await ibService.updateButtonSet(req.businessId, req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/duplicate', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const data = await ibService.duplicateButtonSet(req.businessId, req.params.id);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const data = await ibService.deleteButtonSet(req.businessId, req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/send', async (req, res, next) => {
  try {
    const { conversationId } = req.body;
    const basePublicUrl = `${req.protocol}://${req.get('host')}`;
    const data = await ibService.sendButtonSetToConversation(req.businessId, req.params.id, conversationId, basePublicUrl);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
