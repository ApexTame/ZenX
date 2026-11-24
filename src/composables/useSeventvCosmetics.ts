import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { getSevenTvUserCosmetics } from '~/lib/seventv/SeventvCosmetics';
import { readToggleSetting } from '~/db/moduleSettings';
import type { KickChatSender } from '~/types/chat';
import type { SevenTvPaint, SevenTvUserCosmetics } from '~/types/seventv';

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

const MaxCosmeticsCacheSize = 4_096;
const MaxConcurrentCosmeticsRequests = 3;
const CosmeticsCoalesceDelayMs = 150;
const cosmeticsCache = new Map<number, SevenTvUserCosmetics | null>();
type CosmeticsListener = (cosmetics: SevenTvUserCosmetics | null) => void;
interface CosmeticsRequest {
  controller: AbortController;
  listeners: Set<CosmeticsListener>;
  started: boolean;
  readyAt: number;
}
const pendingCosmetics = new Map<number, CosmeticsRequest>();
let activeRequests = 0;
let scheduleTimer = 0;
let backoffUntil = 0;

function schedulePendingCosmetics(delayMs = 0): void {
  if (scheduleTimer) {
    if (delayMs > 0) return;
    window.clearTimeout(scheduleTimer);
  }
  scheduleTimer = window.setTimeout(
    () => {
      scheduleTimer = 0;
      loadPendingCosmetics();
    },
    Math.max(0, delayMs),
  );
}

function loadPendingCosmetics(): void {
  const now = performance.now();
  if (now < backoffUntil) {
    if (pendingCosmetics.size) schedulePendingCosmetics(backoffUntil - now);
    return;
  }

  let nextReadyIn = Infinity;
  // Prioritize newest mounted rows (LIFO) so fast-scrolling chats don't fetch users about to leave the viewport.
  const entries = [...pendingCosmetics.entries()];
  for (let index = entries.length - 1; index >= 0; index--) {
    if (activeRequests >= MaxConcurrentCosmeticsRequests) break;
    const [userId, request] = entries[index]!;
    if (request.started) continue;
    const wait = request.readyAt - now;
    if (wait > 0) {
      if (wait < nextReadyIn) nextReadyIn = wait;
      continue;
    }
    request.started = true;
    activeRequests++;
    void getSevenTvUserCosmetics(userId, request.controller.signal)
      .then((cosmetics) => {
        if (request.controller.signal.aborted) return;
        cosmeticsCache.set(userId, cosmetics);
        if (cosmeticsCache.size > MaxCosmeticsCacheSize) {
          cosmeticsCache.delete(cosmeticsCache.keys().next().value!);
        }
        request.listeners.forEach((listener) => listener(cosmetics));
      })
      .catch((error: unknown) => {
        if (request.controller.signal.aborted) return;
        if (error instanceof Error && error.message.includes('(429)')) {
          backoffUntil = performance.now() + 15_000;
        }
        request.listeners.forEach((listener) => listener(null));
      })
      .finally(() => {
        if (pendingCosmetics.get(userId) === request) pendingCosmetics.delete(userId);
        activeRequests--;
        loadPendingCosmetics();
      });
  }

  if (activeRequests < MaxConcurrentCosmeticsRequests && Number.isFinite(nextReadyIn)) {
    schedulePendingCosmetics(nextReadyIn);
  }
}

function subscribeCosmetics(userId: number, listener: CosmeticsListener): () => void {
  if (cosmeticsCache.has(userId)) {
    listener(cosmeticsCache.get(userId) ?? null);
    return () => undefined;
  }
  let request = pendingCosmetics.get(userId);
  if (!request) {
    request = {
      controller: new AbortController(),
      listeners: new Set(),
      started: false,
      readyAt: performance.now() + CosmeticsCoalesceDelayMs,
    };
    pendingCosmetics.set(userId, request);
    schedulePendingCosmetics(CosmeticsCoalesceDelayMs);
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
    if (!enabled || cosmeticsCache.has(userId)) return;

    return subscribeCosmetics(userId, (cosmetics) =>
      setState((current) =>
        current.userId === userId && current.cosmetics === cosmetics ? current : { userId, cosmetics },
      ),
    );
  }, [enabled, userId]);

  if (!enabled) return null;
  if (cosmeticsCache.has(userId)) return cosmeticsCache.get(userId) ?? null;
  return state.userId === userId ? state.cosmetics : null;
}

export function useSevenTvUsernameStyle(
  sender: KickChatSender,
  paintsEnabled?: boolean,
  cosmeticsOverride?: SevenTvUserCosmetics | null,
): CSSProperties {
  const enabled = cosmeticsOverride === undefined && (paintsEnabled ?? readToggleSetting('username-paints', true));
  const fetched = useSevenTvCosmetics(sender.id, enabled);
  const cosmetics = cosmeticsOverride !== undefined ? cosmeticsOverride : fetched;
  const fallbackColor = sender.identity.color || '#ffffff';
  return useMemo(() => createSevenTvUsernameStyle(fallbackColor, cosmetics), [cosmetics, fallbackColor]);
}
