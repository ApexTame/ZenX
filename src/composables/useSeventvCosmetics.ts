import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { getSevenTvUserCosmetics } from '~/lib/seventv/SeventvCosmetics';
import { useChatFeature } from '~/composables/useChatFeature';
import type { KickChatSender } from '~/types/chat';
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
  const paint = cosmetics?.paint;
  if (!paint) return { color: fallbackColor };

  const shadows = paint.shadows
    .map(
      (shadow) =>
        `drop-shadow(${shadow.x_offset}px ${shadow.y_offset}px ${shadow.radius}px ${sevenTvColorToRgba(shadow.color)})`,
    )
    .join(' ');

  return {
    color: paint.color == null ? fallbackColor : sevenTvColorToRgba(paint.color),
    backgroundColor: 'currentColor',
    backgroundImage: createPaintBackground(paint),
    backgroundSize: 'cover',
    backgroundClip: 'text',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    ...(shadows ? { filter: shadows } : {}),
  };
}

const cosmeticsCache = new Map<number, SevenTvUserCosmetics | null>();

const pendingCosmetics = new Map<number, Promise<SevenTvUserCosmetics | null>>();

function loadCosmetics(userId: number): Promise<SevenTvUserCosmetics | null> {
  if (cosmeticsCache.has(userId)) return Promise.resolve(cosmeticsCache.get(userId) ?? null);

  const pending = pendingCosmetics.get(userId);
  if (pending) return pending;

  const request = getSevenTvUserCosmetics(userId).then((cosmetics) => {
    cosmeticsCache.set(userId, cosmetics);
    pendingCosmetics.delete(userId);
    return cosmetics;
  });
  pendingCosmetics.set(userId, request);
  return request;
}

export function useSevenTvCosmetics(userId: number, enabled = true): SevenTvUserCosmetics | null {
  const [state, setState] = useState<{ userId: number; cosmetics: SevenTvUserCosmetics | null }>(() => ({
    userId,
    cosmetics: enabled ? (cosmeticsCache.get(userId) ?? null) : null,
  }));

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    void loadCosmetics(userId).then((result) => {
      if (active) setState({ userId, cosmetics: result });
    });
    return (): void => {
      active = false;
    };
  }, [enabled, userId]);

  if (!enabled) return null;
  return state.userId === userId ? state.cosmetics : (cosmeticsCache.get(userId) ?? null);
}

export function useSevenTvUsernameStyle(sender: KickChatSender): CSSProperties {
  const enabled = useChatFeature('sevenTvUsernamePaints');
  const cosmetics = useSevenTvCosmetics(sender.id, enabled);
  const fallbackColor = sender.identity.color || '#ffffff';
  return useMemo(() => createSevenTvUsernameStyle(fallbackColor, cosmetics), [cosmetics, fallbackColor]);
}
