import { NextFunction, Request, Response } from 'express';
import * as customers from '../services/customers';
import { BusinessPartnerListQuery } from '../validators/business-partner';

export const listCustomers = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await customers.listCustomers(res.locals.validatedQuery as BusinessPartnerListQuery) }); }
  catch (error) { next(error); }
};
export const getCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { customer: await customers.getCustomer(req.params.id) } }); }
  catch (error) { next(error); }
};
export const createCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { customer: await customers.createCustomer(req.body) } }); }
  catch (error) { next(error); }
};
export const updateCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { customer: await customers.updateCustomer(req.params.id, req.body) } }); }
  catch (error) { next(error); }
};
export const deactivateCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { await customers.deactivateCustomer(req.params.id); res.status(204).end(); }
  catch (error) { next(error); }
};
