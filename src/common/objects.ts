export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

export function parseRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return asRecord(value);
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

export function unwrapRecord(value: unknown): Record<string, unknown> | null {
  const record = asRecord(value);
  return asRecord(record?.data) ?? record;
}

export function readString(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' && property.trim() ? property.trim() : null;
}

export function readPositiveInteger(...values: unknown[]): number | null {
  for (const value of values) {
    const number = Number(value);
    if (Number.isSafeInteger(number) && number > 0) return number;
  }
  return null;
}

export function readHttpsUrl(value: unknown, key: string, base?: string): string | null {
  const raw = readString(value, key);
  if (!raw) return null;
  try {
    const parsed = base ? new URL(raw, base) : new URL(raw);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function readPath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => asRecord(current)?.[key], value);
}
