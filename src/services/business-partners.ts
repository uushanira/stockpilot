import { col, fn, Model, ModelStatic, Op, UniqueConstraintError, where as sqlWhere, WhereOptions } from 'sequelize';
import { BusinessPartnerListQuery } from '../validators/business-partner';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';

export interface BusinessPartnerFields {
  id: string;
  code: string;
  name: string;
  companyName: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  taxRegistrationNumber: string | null;
  paymentTermsDays: number;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BusinessPartnerRecord = Model & BusinessPartnerFields;
export type BusinessPartnerModel = ModelStatic<BusinessPartnerRecord>;
export type BusinessPartnerSerializer = (record: BusinessPartnerRecord) => Record<string, unknown>;

export class BusinessPartnerError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'BusinessPartnerError';
  }
}

export const publicBusinessPartner = (record: BusinessPartnerRecord) => ({
  id: record.id,
  code: record.code,
  name: record.name,
  companyName: record.companyName,
  contactPerson: record.contactPerson,
  email: record.email,
  phone: record.phone,
  address: record.address,
  city: record.city,
  state: record.state,
  country: record.country,
  postalCode: record.postalCode,
  taxRegistrationNumber: record.taxRegistrationNumber,
  paymentTermsDays: record.paymentTermsDays,
  notes: record.notes,
  isActive: record.isActive,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

export const createBusinessPartnerService = (
  model: BusinessPartnerModel,
  label: string,
  collectionName: 'suppliers' | 'customers',
  serialize: BusinessPartnerSerializer = publicBusinessPartner,
) => {
  const duplicateError = () => new BusinessPartnerError(409, `A ${label} with this code already exists`);

  return {
    async list(query: BusinessPartnerListQuery) {
      const filters: WhereOptions[] = [];
      if (query.isActive !== undefined) filters.push({ isActive: query.isActive });
      if (query.country) filters.push({ country: query.country });
      if (query.search) {
        const escapedSearch = query.search.toLowerCase().replace(/[\\%_]/g, '\\$&');
        filters.push({ [Op.or]: ['name', 'code', 'company_name', 'email'].map((field) => (
          sqlWhere(fn('LOWER', col(field)), { [Op.like]: `%${escapedSearch}%` })
        )) });
      }

      const result = await model.findAndCountAll({
        where: filters.length > 0 ? { [Op.and]: filters } : {},
        order: [['name', 'ASC'], ['id', 'ASC']],
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
      return {
        [collectionName]: result.rows.map((row) => serialize(row)),
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total: result.count,
          totalPages: Math.ceil(result.count / query.pageSize),
        },
      };
    },

    async get(id: string) {
      const record = await model.findByPk(id);
      if (!record) throw new BusinessPartnerError(404, `${label} not found`);
      return serialize(record);
    },

    async create(input: Record<string, unknown>) {
      try {
        return await sequelize.transaction(async (transaction) => {
          const record = await model.create(input as never, { transaction });
          await recordAuditLog({ action: 'CREATE', entityType: label, entityId: record.get('id') as string, newValues: input }, transaction);
          await recordOutboxEvent('BUSINESS_PARTNER_CHANGED', label, record.get('id') as string, { entityType: label, entityId: record.get('id') as string }, transaction);
          return serialize(record);
        });
      } catch (error) {
        if (error instanceof UniqueConstraintError) throw duplicateError();
        throw error;
      }
    },

    async update(id: string, input: Record<string, unknown>) {
      try {
        return await sequelize.transaction(async (transaction) => {
          const record = await model.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
          if (!record) throw new BusinessPartnerError(404, `${label} not found`);
          const previousValues = Object.fromEntries(Object.keys(input).map((key) => [key, record.get(key)]));
          await record.update(input, { transaction });
          await recordAuditLog({ action: 'UPDATE', entityType: label, entityId: id, previousValues, newValues: input }, transaction);
          await recordOutboxEvent('BUSINESS_PARTNER_CHANGED', label, id, { entityType: label, entityId: id }, transaction);
          return serialize(record);
        });
      } catch (error) {
        if (error instanceof UniqueConstraintError) throw duplicateError();
        throw error;
      }
    },

    async deactivate(id: string): Promise<void> {
      await sequelize.transaction(async (transaction) => {
        const record = await model.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!record) throw new BusinessPartnerError(404, `${label} not found`);
        if (!record.get('isActive')) return;
        await record.update({ isActive: false }, { transaction });
        await recordAuditLog({ action: 'DEACTIVATE', entityType: label, entityId: id, previousValues: { isActive: true }, newValues: { isActive: false } }, transaction);
        await recordOutboxEvent('BUSINESS_PARTNER_CHANGED', label, id, { entityType: label, entityId: id }, transaction);
      });
    },
  };
};
