import { NextFunction, Request, Response } from 'express';
import * as warehouses from '../services/warehouses';
import { WarehouseListQuery } from '../services/warehouses';

export const listWarehouses = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await warehouses.listWarehouses(res.locals.validatedQuery as WarehouseListQuery);
    res.status(200).json({ status: 'ok', data: result });
  } catch (error) { next(error); }
};

export const getWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { warehouse: await warehouses.getWarehouse(req.params.id) } }); }
  catch (error) { next(error); }
};

export const createWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { warehouse: await warehouses.createWarehouse(req.body) } }); }
  catch (error) { next(error); }
};

export const updateWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { warehouse: await warehouses.updateWarehouse(req.params.id, req.body) } }); }
  catch (error) { next(error); }
};

export const deleteWarehouse = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { await warehouses.deleteWarehouse(req.params.id); res.status(204).end(); }
  catch (error) { next(error); }
};
