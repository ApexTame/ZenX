export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function readString(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' && property.trim() ? property.trim() : null;
}

export function readHttpsUrl(value: unknown, key: string): string | null {
  const raw = readString(value, key);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function readPath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => asRecord(current)?.[key], value);
}
