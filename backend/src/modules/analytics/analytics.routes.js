import { Router } from 'express';
import * as analyticsService from './analytics.service.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

router.get('/dashboard', async (req, res, next) => {
  try {
    const stats = await analyticsService.getDashboardStats(req.businessId, req.query.timeRange, req.user);
    res.json({ success: true, data: stats });
  } catch (error) {
    next(error);
  }
});

router.get('/report', async (req, res, next) => {
  try {
    const report = await analyticsService.getAnalyticsReport(req.businessId, {
      timeRange: req.query.timeRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    });
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
});

export default router;
