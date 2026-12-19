import { Op, Transaction, UniqueConstraintError } from 'sequelize';
import { CompanySettings, TaxRate } from '../models';
import { sequelize } from '../config/database';
import { recordAuditLog, recordOutboxEvent } from './outbox';
import { currencyPrecision, normalizeCurrency, parsePercentageRate } from './currency-money';
import { CompanySettingsPatch, TaxRateCreateInput, TaxRateListQuery, TaxRatePatchInput } from '../validators/billing';

export class BillingSettingsError extends Error {
  constructor(public readonly statusCode: number, message: string) { super(message); this.name = 'BillingSettingsError'; }
}

const publicSettings = (settings: CompanySettings) => ({
  id: settings.id,
  companyName: settings.companyName,
  address: settings.address,
  city: settings.city,
  state: settings.state,
  country: settings.country,
  postalCode: settings.postalCode,
  email: settings.email,
  phone: settings.phone,
  taxRegistrationNumber: settings.taxRegistrationNumber,
  currency: settings.currency,
  invoicePrefix: settings.invoicePrefix,
  defaultPaymentTermsDays: settings.defaultPaymentTermsDays,
  createdAt: settings.createdAt,
  updatedAt: settings.updatedAt,
});

const publicTaxRate = (rate: TaxRate) => ({
  id: rate.id, name: rate.name, rate: String(rate.rate), description: rate.description,
  isActive: rate.isActive, createdAt: rate.createdAt, updatedAt: rate.updatedAt,
});

const validateCurrency = (currency: string) => {
  try { normalizeCurrency(currency); currencyPrecision(currency); }
  catch (error) { throw new BillingSettingsError(400, (error as Error).message); }
};

export const getCompanySettings = async () => {
  const settings = await CompanySettings.findOne({ where: { singletonKey: 1 } });
  if (!settings) throw new BillingSettingsError(404, 'Company settings have not been configured');
  return publicSettings(settings);
};

export const patchCompanySettings = async (input: CompanySettingsPatch) => {
  if (input.currency) validateCurrency(input.currency);
  const values = { ...input, ...(input.email ? { email: input.email.trim().toLowerCase() } : {}) };
  const settings = await sequelize.transaction(async (transaction) => {
    let record = await CompanySettings.findOne({ where: { singletonKey: 1 }, transaction, lock: transaction.LOCK.UPDATE });
    if (!record) {
      if (!input.companyName) throw new BillingSettingsError(400, 'companyName is required when configuring company settings for the first time');
      record = await CompanySettings.create({ ...values, companyName: input.companyName, singletonKey: 1 }, { transaction });
      await recordAuditLog({ action: 'CREATE', entityType: 'company_settings', entityId: record.id, newValues: values }, transaction);
    } else {
      const previousValues = Object.fromEntries(Object.keys(values).map((key) => [key, record!.get(key)]));
      await record.update(values, { transaction });
      await recordAuditLog({ action: 'UPDATE', entityType: 'company_settings', entityId: record.id, previousValues, newValues: values }, transaction);
    }
    await recordOutboxEvent('COMPANY_SETTINGS_CHANGED', 'company_settings', record.id, { settingsId: record.id }, transaction);
    return record;
  });
  return publicSettings(settings);
};

export const createTaxRate = async (input: TaxRateCreateInput) => {
  try {
    parsePercentageRate(input.rate);
    return publicTaxRate(await sequelize.transaction(async (transaction) => {
      const rate = await TaxRate.create(input, { transaction });
      await recordAuditLog({ action: 'CREATE', entityType: 'tax_rate', entityId: rate.id, newValues: input }, transaction);
      await recordOutboxEvent('TAX_RATE_CHANGED', 'tax_rate', rate.id, { taxRateId: rate.id }, transaction);
      return rate;
    }));
  } catch (error) {
    if (error instanceof RangeError) throw new BillingSettingsError(400, error.message);
    if (error instanceof UniqueConstraintError) throw new BillingSettingsError(409, 'A tax rate with this name already exists');
    throw error;
  }
};

export const listTaxRates = async (query: TaxRateListQuery) => {
  const where: Record<PropertyKey, unknown> = {};
  if (query.isActive !== undefined) where.isActive = query.isActive;
  if (query.search) where[Op.or] = [
    { name: { [Op.like]: `%${query.search}%` } },
    { description: { [Op.like]: `%${query.search}%` } },
  ];
  const result = await TaxRate.findAndCountAll({
    where, order: [['name', 'ASC'], ['id', 'ASC']], limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });
  return {
    taxRates: result.rows.map(publicTaxRate),
    pagination: { page: query.page, pageSize: query.pageSize, total: result.count, totalPages: Math.ceil(result.count / query.pageSize) },
  };
};

export const getTaxRate = async (id: string) => {
  const rate = await TaxRate.findByPk(id);
  if (!rate) throw new BillingSettingsError(404, 'Tax rate not found');
  return publicTaxRate(rate);
};

export const updateTaxRate = async (id: string, input: TaxRatePatchInput) => {
  if (input.rate !== undefined) {
    try { parsePercentageRate(input.rate); }
    catch (error) { throw new BillingSettingsError(400, (error as Error).message); }
  }
  try {
    const rate = await sequelize.transaction(async (transaction) => {
      const record = await TaxRate.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!record) throw new BillingSettingsError(404, 'Tax rate not found');
      const previousValues = Object.fromEntries(Object.keys(input).map((key) => [key, record.get(key)]));
      await record.update(input, { transaction });
      await recordAuditLog({ action: input.isActive === false ? 'DEACTIVATE' : 'UPDATE', entityType: 'tax_rate', entityId: id, previousValues, newValues: input }, transaction);
      await recordOutboxEvent('TAX_RATE_CHANGED', 'tax_rate', id, { taxRateId: id }, transaction);
      return record;
    });
    return publicTaxRate(rate);
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new BillingSettingsError(409, 'A tax rate with this name already exists');
    throw error;
  }
};

export const deactivateTaxRate = async (id: string): Promise<void> => {
  await sequelize.transaction(async (transaction) => {
    const rate = await TaxRate.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!rate) throw new BillingSettingsError(404, 'Tax rate not found');
    if (!rate.isActive) return;
    await rate.update({ isActive: false }, { transaction });
    await recordAuditLog({ action: 'DEACTIVATE', entityType: 'tax_rate', entityId: id, previousValues: { isActive: true }, newValues: { isActive: false } }, transaction);
    await recordOutboxEvent('TAX_RATE_CHANGED', 'tax_rate', id, { taxRateId: id }, transaction);
  });
};

export const assertBillingSettingsConfigured = async (transaction?: Transaction) => {
  const settings = await CompanySettings.findOne({
    where: { singletonKey: 1 },
    ...(transaction ? { transaction, lock: transaction.LOCK.UPDATE } : {}),
  });
  if (!settings) throw new BillingSettingsError(409, 'Configure company settings before creating invoices');
  return settings;
};
