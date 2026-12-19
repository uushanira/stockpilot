import { NextFunction, Request, Response } from 'express';
import * as settings from '../services/billing-settings';
import { CompanySettingsPatch, TaxRateCreateInput, TaxRateListQuery, TaxRatePatchInput } from '../validators/billing';

export const getCompanySettings = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { companySettings: await settings.getCompanySettings() } }); }
  catch (error) { next(error); }
};
export const patchCompanySettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { companySettings: await settings.patchCompanySettings(req.body as CompanySettingsPatch) } }); }
  catch (error) { next(error); }
};
export const createTaxRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { taxRate: await settings.createTaxRate(req.body as TaxRateCreateInput) } }); }
  catch (error) { next(error); }
};
export const listTaxRates = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await settings.listTaxRates(res.locals.validatedQuery as TaxRateListQuery) }); }
  catch (error) { next(error); }
};
export const getTaxRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { taxRate: await settings.getTaxRate(req.params.id) } }); }
  catch (error) { next(error); }
};
export const updateTaxRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { taxRate: await settings.updateTaxRate(req.params.id, req.body as TaxRatePatchInput) } }); }
  catch (error) { next(error); }
};
export const deactivateTaxRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { await settings.deactivateTaxRate(req.params.id); res.status(204).end(); }
  catch (error) { next(error); }
};
