import { NextFunction, Request, Response } from 'express';
import * as inventory from '../services/inventory';
import { InventoryListQuery, StockMovementListQuery } from '../validators/inventory';

export const listInventory = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await inventory.listInventory(res.locals.validatedQuery as InventoryListQuery) }); }
  catch (error) { next(error); }
};

export const listLowStock = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const query = res.locals.validatedQuery as InventoryListQuery;
    res.status(200).json({ status: 'ok', data: await inventory.listInventory({ ...query, forceLowStock: true }) });
  } catch (error) { next(error); }
};

export const getInventory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { inventory: await inventory.getInventory(req.params.id) } }); }
  catch (error) { next(error); }
};

export const createInventory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { productId, warehouseId, reorderLevel } = req.body;
    res.status(201).json({ status: 'ok', data: { inventory: await inventory.createInventory(productId, warehouseId, reorderLevel, req.auth!.userId) } });
  } catch (error) { next(error); }
};

export const updateReorderLevel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ status: 'ok', data: { inventory: await inventory.updateReorderLevel(req.params.id, req.body.reorderLevel) } });
  } catch (error) { next(error); }
};

export const stockIn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: await inventory.stockIn(req.body, req.auth!.userId) }); }
  catch (error) { next(error); }
};

export const stockOut = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: await inventory.stockOut(req.body, req.auth!.userId) }); }
  catch (error) { next(error); }
};

export const adjustStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: await inventory.adjustStock(req.body, req.auth!.userId) }); }
  catch (error) { next(error); }
};

export const transferStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: await inventory.transferStock(req.body, req.auth!.userId) }); }
  catch (error) { next(error); }
};

export const listStockMovements = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await inventory.listStockMovements(res.locals.validatedQuery as StockMovementListQuery) }); }
  catch (error) { next(error); }
};

export const getStockMovement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { movement: await inventory.getStockMovement(req.params.id) } }); }
  catch (error) { next(error); }
};
