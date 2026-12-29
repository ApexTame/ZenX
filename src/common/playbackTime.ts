export function parsePlaybackTime(value: string): number | null {
  const parts = value.trim().split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;

  const [first = 0, second = 0, third] = parts;
  if (second >= 60 || (third !== undefined && third >= 60)) return null;
  return third === undefined ? first * 60 + second : first * 3_600 + second * 60 + third;
}

export function formatPlaybackTime(seconds: number, omitZeroHours = false): string {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const remainder = totalSeconds % 60;
  const parts = omitZeroHours && !hours ? [minutes, remainder] : [hours, minutes, remainder];
  return parts.map((part) => String(part).padStart(2, '0')).join(':');
}
