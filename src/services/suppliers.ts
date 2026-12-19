import { Supplier } from '../models/supplier';
import { BusinessPartnerModel, BusinessPartnerRecord, createBusinessPartnerService } from './business-partners';

const service = createBusinessPartnerService(Supplier as unknown as BusinessPartnerModel, 'supplier', 'suppliers');

export const listSuppliers = service.list;
export const getSupplier = service.get;
export const createSupplier = (input: Record<string, unknown>) => service.create(input);
export const updateSupplier = (id: string, input: Record<string, unknown>) => service.update(id, input);
export const deactivateSupplier = service.deactivate;
export type SupplierRecord = BusinessPartnerRecord;
