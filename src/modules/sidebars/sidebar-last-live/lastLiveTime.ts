export const SidebarLastLiveSettingId = 'sidebar-last-live';
export const SidebarLastLiveFormatSettingId = 'sidebar-last-live-format';

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });
const timeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400_000],
  ['month', 30 * 86_400_000],
  ['week', 7 * 86_400_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

export function formatLastLive(timestamp: number, format: string, now: number): string {
  if (format === 'date') return dateFormatter.format(timestamp);
  const elapsed = Math.max(0, now - timestamp);
  for (const [unit, duration] of timeUnits) {
    if (elapsed >= duration) return relativeFormatter.format(-Math.floor(elapsed / duration), unit);
  }
  return 'Just now';
}
