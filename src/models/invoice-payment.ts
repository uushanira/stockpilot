import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, NonAttribute } from 'sequelize';
import { sequelize } from '../config/database';
import type { Invoice } from './invoice';
import type { User } from './user';

export enum PaymentMethod { Cash = 'CASH', Card = 'CARD', BankTransfer = 'BANK_TRANSFER', Cheque = 'CHEQUE', Upi = 'UPI', Other = 'OTHER' }

export class InvoicePayment extends Model<InferAttributes<InvoicePayment>, InferCreationAttributes<InvoicePayment>> {
  declare id: CreationOptional<string>;
  declare paymentNumber: string;
  declare invoiceId: string;
  declare amount: string;
  declare currency: string;
  declare paymentDate: Date;
  declare paymentMethod: PaymentMethod;
  declare referenceNumber: CreationOptional<string | null>;
  declare idempotencyKey: string;
  declare requestHash: string;
  declare notes: CreationOptional<string | null>;
  declare recordedBy: string;
  declare invoice?: NonAttribute<Invoice>;
  declare recorder?: NonAttribute<User>;
  declare createdAt: CreationOptional<Date>;
}

InvoicePayment.init({
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  paymentNumber: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: 'payment_number' },
  invoiceId: { type: DataTypes.UUID, allowNull: false, field: 'invoice_id' },
  amount: { type: DataTypes.DECIMAL(15, 3), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false },
  paymentDate: { type: DataTypes.DATE, allowNull: false, field: 'payment_date' },
  paymentMethod: { type: DataTypes.ENUM(...Object.values(PaymentMethod)), allowNull: false, field: 'payment_method' },
  referenceNumber: { type: DataTypes.STRING(120), allowNull: true, field: 'reference_number' },
  idempotencyKey: { type: DataTypes.STRING(128), allowNull: false, unique: true, field: 'idempotency_key' },
  requestHash: { type: DataTypes.STRING(64), allowNull: false, field: 'request_hash' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  recordedBy: { type: DataTypes.UUID, allowNull: false, field: 'recorded_by' },
  createdAt: { type: DataTypes.DATE, allowNull: false },
}, { sequelize, tableName: 'invoice_payments', modelName: 'InvoicePayment', timestamps: false, indexes: [{ name: 'invoice_payments_invoice_date_idx', fields: ['invoice_id', 'payment_date'] }] });
