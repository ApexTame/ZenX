import type { CSSProperties } from 'react';
import type { SevenTvPaint, SevenTvUserCosmetics } from '~/types/Seventv';

export function sevenTvColorToRgba(value: number): string {
  const red = (value >>> 24) & 0xff;
  const green = (value >>> 16) & 0xff;
  const blue = (value >>> 8) & 0xff;
  const alpha = value & 0xff;
  return `rgba(${red}, ${green}, ${blue}, ${(alpha / 255).toFixed(3)})`;
}

function createPaintBackground(paint: SevenTvPaint): string {
  if (paint.function === 'URL') return `url(${JSON.stringify(paint.image_url)})`;

  const stops = paint.stops.map((stop) => `${sevenTvColorToRgba(stop.color)} ${stop.at * 100}%`);
  const repeating = paint.repeat ? 'repeating-' : '';
  if (paint.function === 'RADIAL_GRADIENT') {
    return `${repeating}radial-gradient(${paint.shape || 'circle'}, ${stops.join(', ')})`;
  }
  return `${repeating}linear-gradient(${paint.angle}deg, ${stops.join(', ')})`;
}

export function createSevenTvUsernameStyle(
  fallbackColor: string,
  cosmetics: SevenTvUserCosmetics | null,
): CSSProperties {
  const color = cosmetics?.color == null ? fallbackColor : sevenTvColorToRgba(cosmetics.color);
  const paint = cosmetics?.paint;
  if (!paint) return { color };

  const shadows = paint.shadows
    .map(
      (shadow) =>
        `drop-shadow(${shadow.x_offset}px ${shadow.y_offset}px ${shadow.radius}px ${sevenTvColorToRgba(shadow.color)})`,
    )
    .join(' ');

  return {
    color: paint.color == null ? color : sevenTvColorToRgba(paint.color),
    backgroundColor: 'currentColor',
    backgroundImage: createPaintBackground(paint),
    backgroundSize: 'cover',
    backgroundClip: 'text',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    ...(shadows ? { filter: shadows } : {}),
  };
}
