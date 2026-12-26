export function normalizeHexColor(value: string): string | null {
  const compact = value.trim().replace(/^#/, '');
  if (/^[\da-f]{3}$/i.test(compact)) {
    return `#${[...compact].map((character) => `${character}${character}`).join('')}`.toUpperCase();
  }
  return /^(?:[\da-f]{6}|[\da-f]{8})$/i.test(compact) ? `#${compact.toUpperCase()}` : null;
}

function toLinearChannel(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

const lightForegroundLuminance = toLinearChannel(0xf4 / 255);

/** Composite translucent fills over the ZenX background unless a different surface is supplied. */
export function getContrastColor(value: string, background = '#0A0A0A'): string {
  const hex = normalizeHexColor(value) ?? '#000000';
  const alpha = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) / 255 : 1;
  const surface = alpha < 1 ? (normalizeHexColor(background) ?? '#0A0A0A') : null;
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const fill = Number.parseInt(hex.slice(start, start + 2), 16);
    const base = surface ? Number.parseInt(surface.slice(start, start + 2), 16) : 0;
    return toLinearChannel((fill * alpha + base * (1 - alpha)) / 255);
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const blackContrast = (luminance + 0.05) / 0.05;
  const lightContrast = (lightForegroundLuminance + 0.05) / (luminance + 0.05);
  return blackContrast > lightContrast ? '#000000' : '#F4F4F4';
}

export interface HsvColor {
  hue: number;
  saturation: number;
  value: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function normalizeHsvColor(color: HsvColor): HsvColor {
  return {
    hue: ((color.hue % 360) + 360) % 360,
    saturation: clamp(color.saturation, 0, 100),
    value: clamp(color.value, 0, 100),
  };
}

export function hexToHsv(value: string): HsvColor {
  const hex = normalizeHexColor(value) ?? '#7F7F7F';
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const difference = maximum - minimum;
  let hue = 0;

  if (difference > 0) {
    if (maximum === red) hue = 60 * (((green - blue) / difference) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / difference + 2);
    else hue = 60 * ((red - green) / difference + 4);
  }

  return {
    hue: hue < 0 ? hue + 360 : hue,
    saturation: maximum === 0 ? 0 : (difference / maximum) * 100,
    value: maximum * 100,
  };
}

export function hsvToHex(color: HsvColor): string {
  const normalized = normalizeHsvColor(color);
  const saturation = normalized.saturation / 100;
  const brightness = normalized.value / 100;
  const chroma = brightness * saturation;
  const segment = normalized.hue / 60;
  const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
  const channels =
    segment < 1
      ? [chroma, secondary, 0]
      : segment < 2
        ? [secondary, chroma, 0]
        : segment < 3
          ? [0, chroma, secondary]
          : segment < 4
            ? [0, secondary, chroma]
            : segment < 5
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary];
  const offset = brightness - chroma;
  const toHex = (channel: number): string =>
    Math.round((channel + offset) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channels.map(toHex).join('')}`.toUpperCase();
}
