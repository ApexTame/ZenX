export interface RgbaColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

export interface HsvaColor {
  hue: number;
  saturation: number;
  value: number;
  alpha: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function parseHexColor(value: string): RgbaColor | null {
  const match = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value);
  if (!match) return null;
  const compact = match[1];
  const expanded = compact.length <= 4 ? [...compact].map((character) => `${character}${character}`).join('') : compact;
  const red = Number.parseInt(expanded.slice(0, 2), 16);
  const green = Number.parseInt(expanded.slice(2, 4), 16);
  const blue = Number.parseInt(expanded.slice(4, 6), 16);
  const alpha = expanded.length === 8 ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1;
  return { red, green, blue, alpha };
}

function parseFunctionalColor(value: string): RgbaColor | null {
  const match = /^rgba?\(([^)]+)\)$/i.exec(value);
  if (!match) return null;
  const channels = match[1].split(',').map((channel) => Number(channel.trim()));
  if (channels.length < 3 || channels.some((channel) => !Number.isFinite(channel))) return null;
  return {
    red: clamp(channels[0], 0, 255),
    green: clamp(channels[1], 0, 255),
    blue: clamp(channels[2], 0, 255),
    alpha: clamp(channels[3] ?? 1, 0, 1),
  };
}

export function parseColor(value: string): RgbaColor {
  return (
    parseHexColor(value.trim()) ?? parseFunctionalColor(value.trim()) ?? { red: 127, green: 127, blue: 127, alpha: 1 }
  );
}

export function rgbaToHsva(color: RgbaColor): HsvaColor {
  const red = color.red / 255;
  const green = color.green / 255;
  const blue = color.blue / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;

  if (delta > 0) {
    if (maximum === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }

  return {
    hue: hue < 0 ? hue + 360 : hue,
    saturation: maximum === 0 ? 0 : (delta / maximum) * 100,
    value: maximum * 100,
    alpha: color.alpha,
  };
}

export function normalizeHsva(color: HsvaColor): HsvaColor {
  return {
    hue: ((color.hue % 360) + 360) % 360,
    saturation: clamp(color.saturation, 0, 100),
    value: clamp(color.value, 0, 100),
    alpha: clamp(color.alpha, 0, 1),
  };
}

export function hsvaToRgba(color: HsvaColor): RgbaColor {
  const normalized = normalizeHsva(color);
  const saturation = normalized.saturation / 100;
  const value = normalized.value / 100;
  const chroma = value * saturation;
  const segment = normalized.hue / 60;
  const intermediate = chroma * (1 - Math.abs((segment % 2) - 1));
  const channels =
    segment < 1
      ? [chroma, intermediate, 0]
      : segment < 2
        ? [intermediate, chroma, 0]
        : segment < 3
          ? [0, chroma, intermediate]
          : segment < 4
            ? [0, intermediate, chroma]
            : segment < 5
              ? [intermediate, 0, chroma]
              : [chroma, 0, intermediate];
  const offset = value - chroma;
  return {
    red: Math.round((channels[0] + offset) * 255),
    green: Math.round((channels[1] + offset) * 255),
    blue: Math.round((channels[2] + offset) * 255),
    alpha: normalized.alpha,
  };
}

export function colorToHex(color: RgbaColor): string {
  const channelToHex = (channel: number): string =>
    Math.round(clamp(channel, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${channelToHex(color.red)}${channelToHex(color.green)}${channelToHex(color.blue)}`.toUpperCase();
}

export function formatColor(color: RgbaColor, alpha: boolean): string {
  if (!alpha) return colorToHex(color);
  const opacity = Number(color.alpha.toFixed(2));
  return `rgba(${color.red}, ${color.green}, ${color.blue}, ${opacity})`;
}
