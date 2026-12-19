import { Router } from 'express';
import {
  cancelInvoice, createInvoice, getInvoice, issueInvoice, listInvoicePayments, listInvoices,
  recordInvoicePayment, updateInvoice,
} from '../controllers/invoices';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody } from '../middleware/validate-body';
import { validateIdempotencyKey } from '../middleware/validate-idempotency-key';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { UserRole } from '../models/user-role';
import { createInvoiceSchema, invoiceListQuerySchema, invoicePaymentListQuerySchema, recordPaymentSchema, updateInvoiceSchema } from '../validators/billing';

const router = Router();
const writers = authorize(UserRole.Admin, UserRole.Manager);
router.use(authenticate);
router.get('/', validateQuery(invoiceListQuerySchema), listInvoices);
router.post('/', writers, validateBody(createInvoiceSchema), createInvoice);
router.get('/:id/payments', validateUuidParam('id'), validateQuery(invoicePaymentListQuerySchema), listInvoicePayments);
router.post('/:id/payments', writers, validateUuidParam('id'), validateIdempotencyKey, validateBody(recordPaymentSchema), recordInvoicePayment);
router.post('/:id/issue', writers, validateUuidParam('id'), issueInvoice);
router.post('/:id/cancel', authorize(UserRole.Admin), validateUuidParam('id'), cancelInvoice);
router.patch('/:id', writers, validateUuidParam('id'), validateBody(updateInvoiceSchema), updateInvoice);
router.get('/:id', validateUuidParam('id'), getInvoice);
export default router;
