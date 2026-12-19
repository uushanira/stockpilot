const currencyDigits: Record<string, number> = Object.fromEntries([
  ...'USD EUR GBP CAD AUD NZD CHF CNY INR PKR AED SAR QAR SGD HKD MYR THB TRY ZAR BRL MXN IDR RUB SEK NOK DKK PLN CZK ILS TWD PHP'.split(' ').map((code) => [code, 2]),
  ...'JPY KRW CLP VND ISK'.split(' ').map((code) => [code, 0]),
  ...'OMR KWD BHD JOD TND LYD'.split(' ').map((code) => [code, 3]),
]);
const maxUnitsFor = (digits: number) => {
  const scale = 10n ** BigInt(digits);
  return 999_999_999_999n * scale + scale - 1n;
};

export const normalizeCurrency = (currency: string): string => {
  const normalized = currency.trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(currencyDigits, normalized)) throw new RangeError(`Unsupported currency code: ${currency}`);
  return normalized;
};

export const currencyPrecision = (currency: string): number => currencyDigits[normalizeCurrency(currency)];

export const parseCurrencyAmount = (value: string, currency: string): bigint => {
  const digits = currencyPrecision(currency);
  if (digits === 0 && value.includes('.')) {
    if (/^\d{1,12}\.0+$/.test(value)) return BigInt(value.split('.')[0]);
    throw new RangeError(`Amount must have at most ${digits} decimal places for ${currency}`);
  }
  if (!new RegExp(`^\\d{1,12}(?:\\.\\d{1,${Math.max(digits, 1)}})?$`).test(value)) {
    if (digits === 0 && /^\d{1,12}(?:\.0+)?$/.test(value)) return BigInt(value.split('.')[0]);
    throw new RangeError(`Amount must be non-negative with at most ${digits} decimal places for ${currency}`);
  }
  const [whole, fraction = ''] = value.split('.');
  const scale = 10n ** BigInt(digits);
  const units = BigInt(whole) * scale + BigInt((fraction || '').padEnd(digits, '0') || '0');
  if (units > maxUnitsFor(digits)) throw new RangeError('Amount exceeds DECIMAL(15,3) range');
  return units;
};

/** Parse a DECIMAL value returned by MySQL, allowing only insignificant scale padding. */
export const parsePersistedCurrencyAmount = (value: string, currency: string): bigint => {
  const digits = currencyPrecision(currency);
  if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(value)) throw new RangeError('Invalid persisted monetary decimal');
  const [whole, fraction = ''] = value.split('.');
  const supportedFraction = fraction.slice(0, digits);
  const excessFraction = fraction.slice(digits);
  if (/[1-9]/.test(excessFraction)) {
    throw new RangeError(`Persisted amount has non-zero digits beyond ${digits}-decimal precision for ${currency}`);
  }
  const normalized = digits === 0
    ? whole
    : `${whole}.${supportedFraction.padEnd(digits, '0')}`;
  return parseCurrencyAmount(normalized, currency);
};

export const formatPersistedCurrencyAmount = (value: string, currency: string): string =>
  formatCurrencyAmount(parsePersistedCurrencyAmount(value, currency), currency);

export const roundDecimalToCurrency = (value: string, currency: string): bigint => {
  if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(value)) throw new RangeError('Invalid decimal amount');
  const [whole, fraction = ''] = value.split('.');
  const milliUnits = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  const digits = currencyPrecision(currency);
  const divisor = 10n ** BigInt(3 - digits);
  const rounded = (milliUnits + divisor / 2n) / divisor;
  if (rounded > maxUnitsFor(digits)) throw new RangeError('Amount exceeds DECIMAL(15,3) range');
  return rounded;
};

export const formatCurrencyAmount = (units: bigint, currency: string): string => {
  const digits = currencyPrecision(currency);
  if (units < 0n || units > maxUnitsFor(digits)) throw new RangeError('Amount exceeds DECIMAL(15,3) range');
  if (!digits) return units.toString();
  const scale = 10n ** BigInt(digits);
  return `${units / scale}.${(units % scale).toString().padStart(digits, '0')}`;
};

const multiplyAndRoundHalfUp = (amountUnits: bigint, rateTenThousandthPercent: bigint): bigint => {
  const numerator = amountUnits * rateTenThousandthPercent;
  const denominator = 1_000_000n;
  return (numerator + denominator / 2n) / denominator;
};

export const parsePercentageRate = (value: string): bigint => {
  if (!/^\d{1,3}(?:\.\d{1,4})?$/.test(value)) throw new RangeError('Percentage must have up to 4 decimal places');
  const [whole, fraction = ''] = value.split('.');
  const rate = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
  if (rate > 1_000_000n) throw new RangeError('Percentage cannot exceed 100');
  return rate;
};

export const calculatePercentageOf = (amountUnits: bigint, rateTenThousandthPercent: bigint): bigint =>
  multiplyAndRoundHalfUp(amountUnits, rateTenThousandthPercent);

export const applyPercentageDiscount = (amountUnits: bigint, percentage: string): bigint => {
  const rate = parsePercentageRate(percentage);
  const discount = calculatePercentageOf(amountUnits, rate);
  return discount;
};

export const sumCurrencyAmounts = (amounts: bigint[], currency: string): bigint => {
  const total = amounts.reduce((sum, value) => sum + value, 0n);
  if (total > maxUnitsFor(currencyPrecision(currency))) throw new RangeError('Total exceeds DECIMAL(15,3) range');
  return total;
};

export const calculateTaxUnits = calculatePercentageOf;
