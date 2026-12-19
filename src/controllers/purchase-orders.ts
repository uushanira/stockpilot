import { NextFunction, Request, Response } from 'express';
import * as purchaseOrders from '../services/purchase-orders';
import { GoodsReceiptListQuery, PurchaseOrderListQuery } from '../validators/purchase-orders';

export const listPurchaseOrders = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await purchaseOrders.listPurchaseOrders(res.locals.validatedQuery as PurchaseOrderListQuery) }); }
  catch (error) { next(error); }
};

export const getPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { purchaseOrder: await purchaseOrders.getPurchaseOrder(req.params.id) } }); }
  catch (error) { next(error); }
};

export const createPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(201).json({ status: 'ok', data: { purchaseOrder: await purchaseOrders.createPurchaseOrder(req.body, req.auth!.userId) } }); }
  catch (error) { next(error); }
};

export const updatePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { purchaseOrder: await purchaseOrders.updatePurchaseOrder(req.params.id, req.body) } }); }
  catch (error) { next(error); }
};

export const approvePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { purchaseOrder: await purchaseOrders.approvePurchaseOrder(req.params.id, req.auth!.userId) } }); }
  catch (error) { next(error); }
};

export const cancelPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { purchaseOrder: await purchaseOrders.cancelPurchaseOrder(req.params.id) } }); }
  catch (error) { next(error); }
};

export const receivePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const idempotencyKey = res.locals.idempotencyKey as string;
    const receipt = await purchaseOrders.receivePurchaseOrder(req.params.id, req.body, req.auth!.userId, idempotencyKey);
    res.status(201).json({ status: 'ok', data: { goodsReceipt: receipt } });
  } catch (error) { next(error); }
};

export const listPurchaseOrderReceipts = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ status: 'ok', data: await purchaseOrders.listPurchaseOrderReceipts(
      _req.params.id,
      res.locals.validatedQuery as GoodsReceiptListQuery,
    ) });
  } catch (error) { next(error); }
};

export const listGoodsReceipts = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: await purchaseOrders.listGoodsReceipts(res.locals.validatedQuery as GoodsReceiptListQuery) }); }
  catch (error) { next(error); }
};

export const getGoodsReceipt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { res.status(200).json({ status: 'ok', data: { goodsReceipt: await purchaseOrders.getGoodsReceipt(req.params.id) } }); }
  catch (error) { next(error); }
};
