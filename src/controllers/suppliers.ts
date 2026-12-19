import { NextFunction, Request, Response } from 'express';
import * as suppliers from '../services/suppliers';
import { BusinessPartnerListQuery } from '../validators/business-partner';

export const listSuppliers = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await suppliers.listSuppliers(res.locals.validatedQuery as BusinessPartnerListQuery) }); }
  catch (error) { next(error); }
};
export const getSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { supplier: await suppliers.getSupplier(req.params.id) } }); }
  catch (error) { next(error); }
};
export const createSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { supplier: await suppliers.createSupplier(req.body) } }); }
  catch (error) { next(error); }
};
export const updateSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { supplier: await suppliers.updateSupplier(req.params.id, req.body) } }); }
  catch (error) { next(error); }
};
export const deactivateSupplier = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { await suppliers.deactivateSupplier(req.params.id); res.status(204).end(); }
  catch (error) { next(error); }
};
