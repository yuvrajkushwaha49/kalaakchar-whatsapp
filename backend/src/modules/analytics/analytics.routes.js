import { Router } from 'express';
import { z } from 'zod';
import * as analyticsService from './analytics.service.js';
import { getReport, getReportsForExport } from './reports.service.js';
import { toCsv, toWorkbook } from './reportExport.js';
import { authenticate } from '../../middleware/auth.js';
import { requireRole, requireTenant } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';

const router = Router();
const canViewReports = requireRole(['owner', 'admin', 'marketer']);

const filters = {
  from: z.string().optional(),
  to: z.string().optional(),
  accountId: z.string().regex(/^\d+$/, 'Invalid WhatsApp number').optional()
};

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

router.get('/reports/:section', canViewReports, validate({ query: z.object(filters) }), async (req, res, next) => {
  try {
    const data = await getReport(req.params.section, { businessId: req.businessId, ...req.query }, req.user.role);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// CSV holds one table, so it needs `table`. Excel holds every table of the report.
const exportQuery = z.object({ ...filters, format: z.enum(['csv', 'xlsx']).default('xlsx'), table: z.string().optional() });

router.get('/reports/:section/export', canViewReports, validate({ query: exportQuery }), async (req, res, next) => {
  try {
    const { format, table, ...query } = req.query;
    const { section } = req.params;
    const result = await getReportsForExport(section, { businessId: req.businessId, ...query }, req.user.role);
    const name = `${section}${table ? `-${table}` : ''}-${result.range.from}-to-${result.range.to}`.replace(/[^\w-]/g, '');

    if (format === 'csv') {
      const tables = result.reports[0].tables;
      const chosen = table ? tables.find((t) => t.key === table) : tables[0];
      if (!chosen || section === 'all') {
        return res.status(400).json({ success: false, error: { message: 'Choose a table to download as CSV.', code: 'TABLE_REQUIRED' } });
      }
      res.attachment(`${name}.csv`).type('text/csv').send(toCsv(chosen, result.range.timeZone));
    } else {
      const workbook = await toWorkbook(result);
      res.attachment(`${name}.xlsx`).type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(workbook);
    }
  } catch (error) {
    next(error);
  }
});

export default router;
