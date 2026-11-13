export function parsePlaybackTime(value: string): number | null {
  const parts = value.trim().split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;

  const [first = 0, second = 0, third] = parts;
  if (second >= 60 || (third !== undefined && third >= 60)) return null;
  return third === undefined ? first * 60 + second : first * 3_600 + second * 60 + third;
}
