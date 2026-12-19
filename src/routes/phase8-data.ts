import { Router } from 'express';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { UserRole } from '../models/user-role';
import { validateQuery } from '../middleware/validate-query';
import { auditLogQuerySchema, dashboardQuerySchema, reportQuerySchema } from '../validators/phase8';
import { dashboardInventory, dashboardPaymentSummary, dashboardPurchaseTrend, dashboardSalesTrend, dashboardSummary, dashboardTopProducts, getAuditLog, listAuditLogs, report } from '../controllers/phase8-data';
import { validateUuidParam } from '../middleware/validate-uuid-param';

const router = Router();
const managers = authorize(UserRole.Admin, UserRole.Manager);
router.use(authenticate);
router.get('/dashboard/summary', validateQuery(dashboardQuerySchema), dashboardSummary);
router.get('/dashboard/inventory-summary', validateQuery(dashboardQuerySchema), dashboardInventory);
router.get('/dashboard/top-products', validateQuery(dashboardQuerySchema), dashboardTopProducts);
router.get('/dashboard/sales-trend', managers, validateQuery(dashboardQuerySchema), dashboardSalesTrend);
router.get('/dashboard/purchase-trend', managers, validateQuery(dashboardQuerySchema), dashboardPurchaseTrend);
router.get('/dashboard/payment-summary', managers, validateQuery(dashboardQuerySchema), dashboardPaymentSummary);
router.get('/reports/:report', validateQuery(reportQuerySchema), (req, res, next) => {
  const operational = ['inventory', 'stock-movements', 'low-stock'];
  if (!operational.includes(req.params.report) && ![UserRole.Admin, UserRole.Manager].includes(req.auth!.role)) {
    res.status(403).json({ status: 'error', message: 'You do not have permission to perform this action' }); return;
  }
  if (!['inventory', 'stock-movements', 'purchases', 'sales', 'invoices', 'payments', 'low-stock', 'overdue-invoices'].includes(req.params.report)) {
    res.status(404).json({ status: 'error', message: 'Report not found' }); return;
  }
  report(req, res, next);
});
router.get('/audit-logs', authorize(UserRole.Admin), validateQuery(auditLogQuerySchema), listAuditLogs);
router.get('/audit-logs/:id', authorize(UserRole.Admin), validateUuidParam('id'), getAuditLog);
export default router;
