import { Op } from 'sequelize';
import { GoodsReceipt, PurchaseOrder } from '../src/models';
import {
  listGoodsReceipts,
  listPurchaseOrderReceipts,
  listPurchaseOrders,
  purchaseOrderLineTotal,
  purchaseOrderUnitPriceCents,
} from '../src/services/purchase-orders';
import { purchaseOrderListQuerySchema, goodsReceiptListQuerySchema } from '../src/validators/purchase-orders';

describe('Purchase order service helpers and list construction', () => {
  afterEach(() => jest.restoreAllMocks());

  it('calculates monetary amounts with decimal integer arithmetic', () => {
    expect(purchaseOrderLineTotal('0.10', 3)).toBe('0.30');
    expect(purchaseOrderLineTotal('9999999999999.99', 1)).toBe('9999999999999.99');
    expect(purchaseOrderUnitPriceCents('12.34')).toBe(1234n);
    expect(() => purchaseOrderLineTotal('9999999999999.99', 2)).toThrow(/DECIMAL/);
  });

  it('builds symbol-aware purchase order filters and stable pagination', async () => {
    const find = jest.spyOn(PurchaseOrder, 'findAndCountAll').mockResolvedValue({ count: 1, rows: [] } as never);
    const query = purchaseOrderListQuerySchema.parse({ search: 'po-2026', supplierId: 'a1000000-0000-4000-8000-000000000010', status: 'APPROVED', page: '2', pageSize: '7' });
    await listPurchaseOrders(query);
    const options = find.mock.calls[0][0] as { where: Record<PropertyKey, unknown>; limit: number; offset: number; order: unknown };
    const filters = options.where[Op.and] as Array<Record<PropertyKey, unknown>>;
    expect(filters).toContainEqual({ supplierId: query.supplierId });
    expect(filters).toContainEqual({ status: 'APPROVED' });
    const search = filters.find((filter) => Object.prototype.hasOwnProperty.call(filter, 'attribute')) as {
      attribute: { fn: string; args: Array<{ col: string }> };
      logic: Record<PropertyKey, unknown>;
    } | undefined;
    expect(search).toBeDefined();
    expect(search?.attribute.fn).toBe('LOWER');
    expect(search?.attribute.args[0].col).toBe('order_number');
    expect(search?.logic[Op.like]).toBe('%po-2026%');
    expect(options.limit).toBe(7);
    expect(options.offset).toBe(7);
    expect(options.order).toEqual([['orderDate', 'DESC'], ['id', 'ASC']]);
  });

  it('filters receipts by dates, supplier and warehouse, with pagination', async () => {
    const find = jest.spyOn(GoodsReceipt, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] } as never);
    const query = goodsReceiptListQuerySchema.parse({ supplierId: 'a1000000-0000-4000-8000-000000000010', warehouseId: 'a1000000-0000-4000-8000-000000000011', dateFrom: '2026-01-01', dateTo: '2026-01-31', page: '3', pageSize: '4' });
    await listGoodsReceipts(query);
    const options = find.mock.calls[0][0] as { include: Array<{ where?: Record<string, unknown> }>; limit: number; offset: number; where: Record<PropertyKey, unknown> };
    expect(options.include[0].where).toEqual({ supplierId: query.supplierId, warehouseId: query.warehouseId });
    expect(options.limit).toBe(4);
    expect(options.offset).toBe(8);
    const filters = options.where[Op.and] as Array<Record<string, unknown>>;
    expect(filters).toContainEqual({ receivedDate: { [Op.gte]: query.dateFrom, [Op.lte]: query.dateTo } });
  });

  it('returns no receipts when per-order supplier or warehouse filter does not match', async () => {
    jest.spyOn(PurchaseOrder, 'findByPk').mockResolvedValue(PurchaseOrder.build({
      id: 'a1000000-0000-4000-8000-000000000002',
      orderNumber: 'PO-X', supplierId: 'a1000000-0000-4000-8000-000000000010', warehouseId: 'a1000000-0000-4000-8000-000000000011',
      orderDate: new Date(), status: 'DRAFT' as never, subtotal: '0.00', totalAmount: '0.00', createdBy: 'a1000000-0000-4000-8000-000000000001',
    }));
    const find = jest.spyOn(GoodsReceipt, 'findAndCountAll');
    const query = goodsReceiptListQuerySchema.parse({ supplierId: 'a1000000-0000-4000-8000-000000000099' });
    const result = await listPurchaseOrderReceipts('a1000000-0000-4000-8000-000000000002', query);
    expect(result.pagination.total).toBe(0);
    expect(result.goodsReceipts).toEqual([]);
    expect(find).not.toHaveBeenCalled();
  });
});
