import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Customer } from './customer';
import type { InvoiceItem } from './invoice-item';
import type { InvoicePayment } from './invoice-payment';
import type { SalesOrder } from './sales-order';
import type { SalesShipment } from './sales-shipment';
import type { User } from './user';

export enum InvoiceStatus {
  Draft = 'DRAFT',
  Issued = 'ISSUED',
  PartiallyPaid = 'PARTIALLY_PAID',
  Paid = 'PAID',
  Cancelled = 'CANCELLED',
}

export class Invoice extends Model<InferAttributes<Invoice>, InferCreationAttributes<Invoice>> {
  declare id: CreationOptional<string>;
  declare invoiceNumber: string;
  declare salesOrderId: string;
  declare salesShipmentId: string;
  declare customerId: string;
  declare invoiceDate: Date;
  declare dueDate: Date;
  declare currency: string;
  declare subtotal: string;
  declare discountAmount: string;
  declare taxableAmount: string;
  declare taxAmount: string;
  declare totalAmount: string;
  declare paidAmount: CreationOptional<string>;
  declare balanceAmount: string;
  declare status: CreationOptional<InvoiceStatus>;
  declare notes: CreationOptional<string | null>;
  declare billingAddressSnapshot: Record<string, unknown>;
  declare companyDetailsSnapshot: Record<string, unknown>;
  declare createdBy: string;
  declare issuedAt: CreationOptional<Date | null>;
  declare customer?: NonAttribute<Customer>;
  declare salesOrder?: NonAttribute<SalesOrder>;
  declare salesShipment?: NonAttribute<SalesShipment>;
  declare items?: NonAttribute<InvoiceItem[]>;
  declare payments?: NonAttribute<InvoicePayment[]>;
  declare creator?: NonAttribute<User>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Invoice.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  invoiceNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'invoice_number' },
  salesOrderId: { type: DataTypes.UUID, allowNull: false, field: 'sales_order_id' },
  salesShipmentId: { type: DataTypes.UUID, allowNull: false, unique: true, field: 'sales_shipment_id' },
  customerId: { type: DataTypes.UUID, allowNull: false, field: 'customer_id' },
  invoiceDate: { type: DataTypes.DATE, allowNull: false, field: 'invoice_date' },
  dueDate: { type: DataTypes.DATE, allowNull: false, field: 'due_date' },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  subtotal: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
  discountAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'discount_amount' },
  taxableAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'taxable_amount' },
  taxAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'tax_amount' },
  totalAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'total_amount' },
  paidAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, defaultValue: '0', field: 'paid_amount' },
  balanceAmount: { type: DataTypes.DECIMAL(15, 3), allowNull: false, field: 'balance_amount' },
  status: { type: DataTypes.ENUM(...Object.values(InvoiceStatus)), allowNull: false, defaultValue: InvoiceStatus.Draft },
  notes: { type: DataTypes.TEXT, allowNull: true },
  billingAddressSnapshot: { type: DataTypes.JSON, allowNull: false, field: 'billing_address_snapshot' },
  companyDetailsSnapshot: { type: DataTypes.JSON, allowNull: false, field: 'company_details_snapshot' },
  createdBy: { type: DataTypes.UUID, allowNull: false, field: 'created_by' },
  issuedAt: { type: DataTypes.DATE, allowNull: true, field: 'issued_at' },
  createdAt: DataTypes.DATE,
  updatedAt: DataTypes.DATE,
}, {
  sequelize, tableName: 'invoices', modelName: 'Invoice',
  indexes: [
    { name: 'invoices_customer_date_idx', fields: ['customer_id', 'invoice_date'] },
    { name: 'invoices_status_due_date_idx', fields: ['status', 'due_date'] },
  ],
});
