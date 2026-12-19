import { Customer } from '../models/customer';
import { BusinessPartnerModel, BusinessPartnerRecord, createBusinessPartnerService, publicBusinessPartner } from './business-partners';

const serializeCustomer = (record: BusinessPartnerRecord) => ({
  ...publicBusinessPartner(record),
  creditLimit: String((record as Customer).creditLimit),
});

const service = createBusinessPartnerService(Customer as unknown as BusinessPartnerModel, 'customer', 'customers', serializeCustomer);

export const listCustomers = service.list;
export const getCustomer = service.get;
export const createCustomer = (input: Record<string, unknown>) => service.create(input);
export const updateCustomer = (id: string, input: Record<string, unknown>) => service.update(id, input);
export const deactivateCustomer = service.deactivate;
export type CustomerRecord = BusinessPartnerRecord & Pick<Customer, 'creditLimit'>;
