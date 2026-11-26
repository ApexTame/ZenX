const numberFormatters = new Map<string, Intl.NumberFormat>();
const longDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' });

const EnglishMonths: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

function getNumberFormatter(options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = options ? JSON.stringify(options) : 'default';
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, options);
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

export function formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return getNumberFormatter(options).format(value);
}

export function formatLocaleDecimal(value: number, fractionDigits: number): string {
  return formatLocaleNumber(value, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatLocalePercent(ratio: number, fractionDigits = 1): string {
  return formatLocaleNumber(ratio, {
    style: 'percent',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatLocaleDateHeading(heading: string): string {
  const match = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/u.exec(heading.trim());
  if (!match) return heading;

  const month = EnglishMonths[match[1]!.toLowerCase()];
  if (month === undefined) return heading;

  const day = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return heading;

  return longDateFormatter.format(date);
}
