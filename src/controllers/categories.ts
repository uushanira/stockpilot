import { NextFunction, Request, Response } from 'express';
import * as catalog from '../services/catalog';

export const listCategories = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ status: 'ok', data: { categories: await catalog.listCategories() } });
  } catch (error) {
    next(error);
  }
};

export const getCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({ status: 'ok', data: { category: await catalog.getCategory(req.params.id) } });
  } catch (error) {
    next(error);
  }
};

export const createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = await catalog.createCategory(req.body);
    res.status(201).json({ status: 'ok', data: { category } });
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = await catalog.updateCategory(req.params.id, req.body);
    res.status(200).json({ status: 'ok', data: { category } });
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await catalog.deleteCategory(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
