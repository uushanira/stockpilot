import { NextFunction, Request, Response } from 'express';
import * as catalog from '../services/catalog';
import { ProductListQuery } from '../services/catalog';

export const listProducts = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await catalog.listProducts(res.locals.validatedQuery as ProductListQuery);
    res.status(200).json({ status: 'ok', data: result });
  } catch (error) {
    next(error);
  }
};

export const getProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await catalog.getProduct(req.params.id);
    res.status(200).json({ status: 'ok', data: { product } });
  } catch (error) {
    next(error);
  }
};

export const createProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await catalog.createProduct(req.body);
    res.status(201).json({ status: 'ok', data: { product } });
  } catch (error) {
    next(error);
  }
};

export const updateProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await catalog.updateProduct(req.params.id, req.body);
    res.status(200).json({ status: 'ok', data: { product } });
  } catch (error) {
    next(error);
  }
};

export const deleteProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await catalog.deleteProduct(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
