import { Category } from './category';
import { Product } from './product';
import { Warehouse } from './warehouse';
import { Inventory } from './inventory';
import { StockMovement } from './stock-movement';
import { MovementType } from './stock-movement';
import { User } from './user';
import { Supplier } from './supplier';
import { Customer } from './customer';
import { PurchaseOrder, PurchaseOrderStatus } from './purchase-order';
import { PurchaseOrderItem } from './purchase-order-item';
import { GoodsReceipt } from './goods-receipt';
import { GoodsReceiptItem } from './goods-receipt-item';
import { SalesOrder, SalesOrderStatus } from './sales-order';
import { SalesOrderItem } from './sales-order-item';
import { SalesShipment } from './sales-shipment';
import { SalesShipmentItem } from './sales-shipment-item';
import { CompanySettings } from './company-settings';
import { TaxRate } from './tax-rate';
import { Invoice, InvoiceStatus } from './invoice';
import { InvoiceItem, InvoiceDiscountType } from './invoice-item';
import { InvoicePayment, PaymentMethod } from './invoice-payment';
import { AuditLog, Notification, NotificationDelivery, NotificationPreference, OutboxEvent } from './phase8';

User.hasMany(Notification, { as: 'notifications', foreignKey: { name: 'userId', allowNull: false }, onDelete: 'RESTRICT' });
Notification.belongsTo(User, { as: 'user', foreignKey: 'userId', onDelete: 'RESTRICT' });
User.hasMany(NotificationPreference, { as: 'notificationPreferences', foreignKey: { name: 'userId', allowNull: false }, onDelete: 'RESTRICT' });
NotificationPreference.belongsTo(User, { as: 'user', foreignKey: 'userId', onDelete: 'RESTRICT' });
Notification.hasMany(NotificationDelivery, { as: 'deliveries', foreignKey: { name: 'notificationId', allowNull: false }, onDelete: 'RESTRICT' });
NotificationDelivery.belongsTo(Notification, { as: 'notification', foreignKey: 'notificationId', onDelete: 'RESTRICT' });
User.hasMany(AuditLog, { as: 'auditLogs', foreignKey: { name: 'userId', allowNull: true }, onDelete: 'RESTRICT' });
AuditLog.belongsTo(User, { as: 'actor', foreignKey: 'userId', onDelete: 'RESTRICT' });

Category.hasMany(Product, {
  as: 'products',
  foreignKey: { name: 'categoryId', allowNull: false },
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});

Product.belongsTo(Category, { as: 'category', foreignKey: 'categoryId' });

Product.hasMany(Inventory, { as: 'inventory', foreignKey: { name: 'productId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Inventory.belongsTo(Product, { as: 'product', foreignKey: 'productId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

Warehouse.hasMany(Inventory, { as: 'inventory', foreignKey: { name: 'warehouseId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Inventory.belongsTo(Warehouse, { as: 'warehouse', foreignKey: 'warehouseId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

Inventory.hasMany(StockMovement, { as: 'movements', foreignKey: { name: 'inventoryId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
StockMovement.belongsTo(Inventory, { as: 'inventory', foreignKey: 'inventoryId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

User.hasMany(StockMovement, { as: 'stockMovements', foreignKey: { name: 'performedBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
StockMovement.belongsTo(User, { as: 'performedByUser', foreignKey: 'performedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

Supplier.hasMany(PurchaseOrder, { as: 'purchaseOrders', foreignKey: { name: 'supplierId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.belongsTo(Supplier, { as: 'supplier', foreignKey: 'supplierId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Warehouse.hasMany(PurchaseOrder, { as: 'purchaseOrders', foreignKey: { name: 'warehouseId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.belongsTo(Warehouse, { as: 'warehouse', foreignKey: 'warehouseId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(PurchaseOrder, { as: 'createdPurchaseOrders', foreignKey: { name: 'createdBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(PurchaseOrder, { as: 'approvedPurchaseOrders', foreignKey: { name: 'approvedBy', allowNull: true }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.belongsTo(User, { as: 'creator', foreignKey: 'createdBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.belongsTo(User, { as: 'approver', foreignKey: 'approvedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.hasMany(PurchaseOrderItem, { as: 'items', foreignKey: { name: 'purchaseOrderId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrderItem.belongsTo(PurchaseOrder, { as: 'purchaseOrder', foreignKey: 'purchaseOrderId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Product.hasMany(PurchaseOrderItem, { as: 'purchaseOrderItems', foreignKey: { name: 'productId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrderItem.belongsTo(Product, { as: 'product', foreignKey: 'productId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrder.hasMany(GoodsReceipt, { as: 'receipts', foreignKey: { name: 'purchaseOrderId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
GoodsReceipt.belongsTo(PurchaseOrder, { as: 'purchaseOrder', foreignKey: 'purchaseOrderId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(GoodsReceipt, { as: 'goodsReceipts', foreignKey: { name: 'receivedBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
GoodsReceipt.belongsTo(User, { as: 'receiver', foreignKey: 'receivedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
GoodsReceipt.hasMany(GoodsReceiptItem, { as: 'items', foreignKey: { name: 'goodsReceiptId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
GoodsReceiptItem.belongsTo(GoodsReceipt, { as: 'goodsReceipt', foreignKey: 'goodsReceiptId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
PurchaseOrderItem.hasMany(GoodsReceiptItem, { as: 'goodsReceiptItems', foreignKey: { name: 'purchaseOrderItemId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
GoodsReceiptItem.belongsTo(PurchaseOrderItem, { as: 'purchaseOrderItem', foreignKey: 'purchaseOrderItemId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

Customer.hasMany(SalesOrder, { as: 'salesOrders', foreignKey: { name: 'customerId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.belongsTo(Customer, { as: 'customer', foreignKey: 'customerId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Warehouse.hasMany(SalesOrder, { as: 'salesOrders', foreignKey: { name: 'warehouseId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.belongsTo(Warehouse, { as: 'warehouse', foreignKey: 'warehouseId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(SalesOrder, { as: 'createdSalesOrders', foreignKey: { name: 'createdBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(SalesOrder, { as: 'confirmedSalesOrders', foreignKey: { name: 'confirmedBy', allowNull: true }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.belongsTo(User, { as: 'creator', foreignKey: 'createdBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.belongsTo(User, { as: 'confirmer', foreignKey: 'confirmedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.hasMany(SalesOrderItem, { as: 'items', foreignKey: { name: 'salesOrderId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrderItem.belongsTo(SalesOrder, { as: 'salesOrder', foreignKey: 'salesOrderId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Product.hasMany(SalesOrderItem, { as: 'salesOrderItems', foreignKey: { name: 'productId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrderItem.belongsTo(Product, { as: 'product', foreignKey: 'productId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.hasMany(SalesShipment, { as: 'shipments', foreignKey: { name: 'salesOrderId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipment.belongsTo(SalesOrder, { as: 'salesOrder', foreignKey: 'salesOrderId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(SalesShipment, { as: 'salesShipments', foreignKey: { name: 'shippedBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipment.belongsTo(User, { as: 'shipper', foreignKey: 'shippedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipment.hasMany(SalesShipmentItem, { as: 'items', foreignKey: { name: 'salesShipmentId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipmentItem.belongsTo(SalesShipment, { as: 'salesShipment', foreignKey: 'salesShipmentId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrderItem.hasMany(SalesShipmentItem, { as: 'shipmentItems', foreignKey: { name: 'salesOrderItemId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipmentItem.belongsTo(SalesOrderItem, { as: 'salesOrderItem', foreignKey: 'salesOrderItemId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

TaxRate.hasMany(Product, { as: 'products', foreignKey: { name: 'taxRateId', allowNull: true }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Product.belongsTo(TaxRate, { as: 'taxRate', foreignKey: 'taxRateId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesOrder.hasMany(Invoice, { as: 'invoices', foreignKey: { name: 'salesOrderId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.belongsTo(SalesOrder, { as: 'salesOrder', foreignKey: 'salesOrderId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipment.hasOne(Invoice, { as: 'invoice', foreignKey: { name: 'salesShipmentId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.belongsTo(SalesShipment, { as: 'salesShipment', foreignKey: 'salesShipmentId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Customer.hasMany(Invoice, { as: 'invoices', foreignKey: { name: 'customerId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.belongsTo(Customer, { as: 'customer', foreignKey: 'customerId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(Invoice, { as: 'createdInvoices', foreignKey: { name: 'createdBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.belongsTo(User, { as: 'creator', foreignKey: 'createdBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.hasMany(InvoiceItem, { as: 'items', foreignKey: { name: 'invoiceId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoiceItem.belongsTo(Invoice, { as: 'invoice', foreignKey: 'invoiceId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
SalesShipmentItem.hasMany(InvoiceItem, { as: 'invoiceItems', foreignKey: { name: 'salesShipmentItemId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoiceItem.belongsTo(SalesShipmentItem, { as: 'salesShipmentItem', foreignKey: 'salesShipmentItemId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Product.hasMany(InvoiceItem, { as: 'invoiceItems', foreignKey: { name: 'productId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoiceItem.belongsTo(Product, { as: 'product', foreignKey: 'productId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
TaxRate.hasMany(InvoiceItem, { as: 'invoiceItems', foreignKey: { name: 'taxRateId', allowNull: true }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoiceItem.belongsTo(TaxRate, { as: 'taxRateRecord', foreignKey: 'taxRateId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
Invoice.hasMany(InvoicePayment, { as: 'payments', foreignKey: { name: 'invoiceId', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoicePayment.belongsTo(Invoice, { as: 'invoice', foreignKey: 'invoiceId', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
User.hasMany(InvoicePayment, { as: 'invoicePayments', foreignKey: { name: 'recordedBy', allowNull: false }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' });
InvoicePayment.belongsTo(User, { as: 'recorder', foreignKey: 'recordedBy', onDelete: 'RESTRICT', onUpdate: 'CASCADE' });

export {
  Category, Product, Warehouse, Inventory, StockMovement, MovementType, User, Supplier, Customer,
  PurchaseOrder, PurchaseOrderItem, PurchaseOrderStatus, GoodsReceipt, GoodsReceiptItem,
  SalesOrder, SalesOrderItem, SalesOrderStatus, SalesShipment, SalesShipmentItem,
  CompanySettings, TaxRate, Invoice, InvoiceItem, InvoiceDiscountType, InvoiceStatus, InvoicePayment, PaymentMethod,
  Notification, NotificationPreference, NotificationDelivery, AuditLog, OutboxEvent,
};
