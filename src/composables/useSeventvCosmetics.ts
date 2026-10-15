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
type CosmeticsListener = (cosmetics: SevenTvUserCosmetics | null) => void;
interface CosmeticsRequest {
  controller: AbortController;
  listeners: Set<CosmeticsListener>;
  started: boolean;
}
const pendingCosmetics = new Map<number, CosmeticsRequest>();
let activeRequests = 0;

function loadPendingCosmetics(): void {
  for (const [userId, request] of pendingCosmetics) {
    if (activeRequests >= 4) break;
    if (request.started) continue;
    request.started = true;
    activeRequests++;
    void getSevenTvUserCosmetics(userId, request.controller.signal)
      .then((cosmetics) => {
        if (request.controller.signal.aborted) return;
        cosmeticsCache.set(userId, cosmetics);
        if (cosmeticsCache.size > 512) cosmeticsCache.delete(cosmeticsCache.keys().next().value!);
        request.listeners.forEach((listener) => listener(cosmetics));
      })
      .catch(() => {
        if (!request.controller.signal.aborted) request.listeners.forEach((listener) => listener(null));
      })
      .finally(() => {
        if (pendingCosmetics.get(userId) === request) pendingCosmetics.delete(userId);
        activeRequests--;
        loadPendingCosmetics();
      });
  }
}

function subscribeCosmetics(userId: number, listener: CosmeticsListener): () => void {
  if (cosmeticsCache.has(userId)) {
    listener(cosmeticsCache.get(userId) ?? null);
    return () => undefined;
  }
  let request = pendingCosmetics.get(userId);
  if (!request) {
    request = { controller: new AbortController(), listeners: new Set(), started: false };
    pendingCosmetics.set(userId, request);
    queueMicrotask(loadPendingCosmetics);
  }
  request.listeners.add(listener);
  return (): void => {
    request.listeners.delete(listener);
    if (request.listeners.size) return;
    request.controller.abort();
    if (pendingCosmetics.get(userId) === request) pendingCosmetics.delete(userId);
  };
}

export function useSevenTvCosmetics(userId: number, enabled = true): SevenTvUserCosmetics | null {
  const [state, setState] = useState<{ userId: number; cosmetics: SevenTvUserCosmetics | null }>(() => ({
    userId,
    cosmetics: enabled ? (cosmeticsCache.get(userId) ?? null) : null,
  }));

  useEffect(() => {
    if (!enabled) return;

    return subscribeCosmetics(userId, (cosmetics) => setState({ userId, cosmetics }));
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
