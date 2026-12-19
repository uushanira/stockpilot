const MAX_DECIMAL_15_2_CENTS = 999_999_999_999_999n;

export const decimalToCents = (value: string): bigint => {
  const [whole, fractional = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fractional.padEnd(2, '0'));
};

export const centsToDecimal = (cents: bigint): string => {
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${fraction}`;
};

export const assertDecimal15_2 = (cents: bigint): void => {
  if (cents < 0n || cents > MAX_DECIMAL_15_2_CENTS) {
    throw new RangeError('Amount exceeds DECIMAL(15,2) range');
  }
};

export const calculateLineTotal = (unitPrice: string, quantity: number): string => {
  const total = decimalToCents(unitPrice) * BigInt(quantity);
  assertDecimal15_2(total);
  return centsToDecimal(total);
};

export const sumDecimalAmounts = (values: string[]): string => {
  const total = values.reduce((sum, value) => sum + decimalToCents(value), 0n);
  assertDecimal15_2(total);
  return centsToDecimal(total);
};
