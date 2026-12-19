import { Router } from 'express';
import { getInvoicePayment, listAllInvoicePayments } from '../controllers/invoices';
import { authenticate } from '../middleware/authenticate';
import { validateQuery } from '../middleware/validate-query';
import { validateUuidParam } from '../middleware/validate-uuid-param';
import { invoicePaymentListQuerySchema } from '../validators/billing';

const router = Router();
router.use(authenticate);
router.get('/', validateQuery(invoicePaymentListQuerySchema), listAllInvoicePayments);
router.get('/:id', validateUuidParam('id'), getInvoicePayment);
export default router;
