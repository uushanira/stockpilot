import { Op } from 'sequelize';
import { SalesOrder } from '../src/models';
import { listSalesOrders } from '../src/services/sales-orders';
import { createSalesOrderSchema, createSalesShipmentSchema, salesOrderListQuerySchema } from '../src/validators/sales-orders';

const productId = 'b1000000-0000-4000-8000-000000000004';
const validOrder = {
  customerId: 'b1000000-0000-4000-8000-000000000010',
  warehouseId: 'b1000000-0000-4000-8000-000000000011',
  items: [{ productId, orderedQuantity: 3, unitPrice: '0.10' }],
};

describe('Sales order validation and query construction', () => {
  afterEach(() => jest.restoreAllMocks());

  it('accepts decimal string prices and rejects duplicates, zero quantity, and invalid prices', () => {
    expect(createSalesOrderSchema.parse(validOrder).items[0].unitPrice).toBe('0.10');
    expect(createSalesOrderSchema.safeParse({ ...validOrder, items: [validOrder.items[0], validOrder.items[0]] }).success).toBe(false);
    expect(createSalesOrderSchema.safeParse({ ...validOrder, items: [{ ...validOrder.items[0], orderedQuantity: 0 }] }).success).toBe(false);
    expect(createSalesOrderSchema.safeParse({ ...validOrder, items: [{ ...validOrder.items[0], unitPrice: '-0.01' }] }).success).toBe(false);
  });

  it('rejects duplicate shipment lines and invalid date ranges', () => {
    const shipItem = { salesOrderItemId: 'b1000000-0000-4000-8000-000000000003', shippedQuantity: 1 };
    expect(createSalesShipmentSchema.safeParse({ items: [shipItem, shipItem] }).success).toBe(false);
    expect(salesOrderListQuerySchema.safeParse({ dateFrom: '2026-06-02', dateTo: '2026-06-01' }).success).toBe(false);
  });

  it('constructs symbol-aware filters and consistent pagination', async () => {
    const find = jest.spyOn(SalesOrder, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    const query = salesOrderListQuerySchema.parse({
      customerId: 'b1000000-0000-4000-8000-000000000010',
      warehouseId: 'b1000000-0000-4000-8000-000000000011',
      status: 'CONFIRMED', search: 'so-test', page: '3', pageSize: '6',
    });
    await listSalesOrders(query);
    const options = find.mock.calls[0][0] as { where: Record<PropertyKey, unknown>; limit: number; offset: number; order: unknown };
    const filters = options.where[Op.and] as Array<Record<PropertyKey, unknown>>;
    expect(filters).toContainEqual({ customerId: query.customerId });
    expect(filters).toContainEqual({ warehouseId: query.warehouseId });
    expect(filters).toContainEqual({ status: 'CONFIRMED' });
    const search = filters.find((filter) => Object.prototype.hasOwnProperty.call(filter, 'attribute')) as { attribute: { fn: string; args: Array<{ col: string }> }; logic: Record<PropertyKey, unknown> };
    expect(search.attribute.fn).toBe('LOWER');
    expect(search.attribute.args[0].col).toBe('order_number');
    expect(search.logic[Op.like]).toBe('%so-test%');
    expect(options).toMatchObject({ limit: 6, offset: 12, order: [['orderDate', 'DESC'], ['id', 'ASC']] });
  });
});
