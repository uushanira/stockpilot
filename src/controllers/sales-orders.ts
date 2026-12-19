import { NextFunction, Request, Response } from 'express';
import * as salesOrders from '../services/sales-orders';
import { SalesOrderListQuery, SalesShipmentListQuery } from '../validators/sales-orders';

export const listSalesOrders = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await salesOrders.listSalesOrders(res.locals.validatedQuery as SalesOrderListQuery) }); }
  catch (error) { next(error); }
};

export const getSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { salesOrder: await salesOrders.getSalesOrder(req.params.id) } }); }
  catch (error) { next(error); }
};

export const createSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { salesOrder: await salesOrders.createSalesOrder(req.body, req.auth!.userId) } }); }
  catch (error) { next(error); }
};

export const updateSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { salesOrder: await salesOrders.updateSalesOrder(req.params.id, req.body) } }); }
  catch (error) { next(error); }
};

export const confirmSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { salesOrder: await salesOrders.confirmSalesOrder(req.params.id, req.auth!.userId) } }); }
  catch (error) { next(error); }
};

export const cancelSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { salesOrder: await salesOrders.cancelSalesOrder(req.params.id) } }); }
  catch (error) { next(error); }
};

export const fulfillSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const shipment = await salesOrders.fulfillSalesOrder(req.params.id, req.body, req.auth!.userId, res.locals.idempotencyKey as string);
    res.status(201).json({ status: 'ok', data: { salesShipment: shipment } });
  } catch (error) { next(error); }
};

export const listSalesOrderShipments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await salesOrders.listSalesOrderShipments(req.params.id, res.locals.validatedQuery as SalesShipmentListQuery) }); }
  catch (error) { next(error); }
};

export const listSalesShipments = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await salesOrders.listSalesShipments(res.locals.validatedQuery as SalesShipmentListQuery) }); }
  catch (error) { next(error); }
};

export const getSalesShipment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { salesShipment: await salesOrders.getSalesShipment(req.params.id) } }); }
  catch (error) { next(error); }
};
