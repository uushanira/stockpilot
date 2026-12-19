import { NextFunction, Request, Response } from 'express';
import * as invoices from '../services/invoices';
import {
  CreateInvoiceInput, InvoiceListQuery, InvoicePaymentListQuery, RecordPaymentInput, UpdateInvoiceInput,
} from '../validators/billing';

export const createInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { invoice: await invoices.generateInvoice(req.body as CreateInvoiceInput, req.auth!.userId) } }); }
  catch (error) { next(error); }
};
export const listInvoices = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await invoices.listInvoices(res.locals.validatedQuery as InvoiceListQuery) }); }
  catch (error) { next(error); }
};
export const getInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { invoice: await invoices.getInvoice(req.params.id) } }); }
  catch (error) { next(error); }
};
export const updateInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { invoice: await invoices.updateInvoice(req.params.id, req.body as UpdateInvoiceInput) } }); }
  catch (error) { next(error); }
};
export const issueInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { invoice: await invoices.issueInvoice(req.params.id) } }); }
  catch (error) { next(error); }
};
export const cancelInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { invoice: await invoices.cancelInvoice(req.params.id) } }); }
  catch (error) { next(error); }
};
export const recordInvoicePayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const payment = await invoices.recordInvoicePayment(req.params.id, req.body as RecordPaymentInput, req.auth!.userId, res.locals.idempotencyKey as string);
    res.status(201).json({ status: 'ok', data: { payment } });
  } catch (error) { next(error); }
};
export const listInvoicePayments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const query = res.locals.validatedQuery as InvoicePaymentListQuery;
    res.status(200).json({ status: 'ok', data: await invoices.listInvoicePayments(req.params.id, query.page, query.pageSize) });
  } catch (error) { next(error); }
};
export const listAllInvoicePayments = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await invoices.listAllInvoicePayments(res.locals.validatedQuery as InvoicePaymentListQuery) }); }
  catch (error) { next(error); }
};
export const getInvoicePayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { payment: await invoices.getInvoicePayment(req.params.id) } }); }
  catch (error) { next(error); }
};
