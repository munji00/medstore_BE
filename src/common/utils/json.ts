/**
 * JSON.stringify replacer that safely converts BigInt values (e.g., Prisma BIGINT catalog IDs)
 * into numbers when within safe JS integer bounds, or strings otherwise.
 */
export function bigIntJsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  return value;
}

export function safeJsonStringify(value: unknown): string {
  return JSON.stringify(value, bigIntJsonReplacer);
}
