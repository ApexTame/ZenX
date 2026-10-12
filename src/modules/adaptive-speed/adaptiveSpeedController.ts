import { asRecord } from '~/common/objects';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';

export interface AdaptiveSpeedPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
}

export function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const candidate = asRecord(value);
  return (
    candidate !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getLiveLatency',
      'getBufferDuration',
      'getPlaybackRate',
      'setPlaybackRate',
    ].every((name) => typeof candidate[name] === 'function')
  );
}

const sampleInterval = 250;
const settlingTime = 3_000;
const minimumBuffer = 0.6;
const initialBuffer = 1.2;
const targetLatency = 0.8;
const stopLatency = 1;
const catchUpConfirmation = 1_000;
const rateTolerance = 0.002;

function bufferedAhead(video: HTMLVideoElement): number {
  for (let index = 0; index < video.buffered.length; index += 1) {
    if (video.buffered.start(index) <= video.currentTime && video.currentTime <= video.buffered.end(index)) {
      return video.buffered.end(index) - video.currentTime;
    }
  }
  return 0;
}

/** One controller owns one native player. All rate writes go through IVS, including restoration. */
export function createAdaptiveSpeedController(video: HTMLVideoElement, player: AdaptiveSpeedPlayer) {
  const pageDocument = video.ownerDocument;
  const listeners = new AbortController();
  let mode: AdaptiveSpeedMode = 'adaptive';
  let maximumRate = 1.03;
  let ownedRate: number | null = null;
  let previousRate = 1;
  let previousPitch = video.preservesPitch;
  let commandRate = 1;
  let writing = false;
  let acknowledgementUntil = 0;
  let stableSince: number | null = null;
  let sampledAt = 0;
  let previousPosition: number | null = null;
  let previousBufferEnd: number | null = null;
  let lastArrival: number | null = null;
  const deliveryGaps: number[] = [];
  let behindSince: number | null = null;
  let catchingUp = false;
  let applyingMode = true;
  let interrupted = false;
  let disposed = false;

  const matchesRate = (rate: number): boolean =>
    Math.abs(player.getPlaybackRate() - rate) < rateTolerance && Math.abs(video.playbackRate - rate) < rateTolerance;

  const attached = (): boolean => video.isConnected && player.getHTMLVideoElement() === video;

  const setNativeRate = (rate: number): void => {
    writing = true;
    try {
      player.setPlaybackRate(rate);
    } finally {
      writing = false;
    }
  };

  const relinquish = (restore: boolean): void => {
    const rate = ownedRate;
    const pending = performance.now() < acknowledgementUntil;
    ownedRate = null;
    acknowledgementUntil = 0;
    if (rate === null) return;
    try {
      if (
        restore &&
        attached() &&
        !isRefreshingStream(video) &&
        (Math.abs(player.getPlaybackRate() - rate) < rateTolerance ||
          (pending && Math.abs(player.getPlaybackRate() - commandRate) < rateTolerance)) &&
        (pending || Math.abs(video.playbackRate - rate) < rateTolerance) &&
        !matchesRate(previousRate)
      ) {
        setNativeRate(previousRate);
      }
    } finally {
      video.preservesPitch = previousPitch;
    }
  };

  const reset = (): void => {
    stableSince = null;
    previousPosition = null;
    previousBufferEnd = null;
    lastArrival = null;
    deliveryGaps.length = 0;
    behindSince = null;
    sampledAt = 0;
    catchingUp = false;
  };

  const writeRate = (rate: number, now: number): void => {
    if (ownedRate !== null && Math.abs(ownedRate - rate) < rateTolerance) return;
    if (ownedRate === null) {
      const current = player.getPlaybackRate();
      if (!Number.isFinite(current) || !matchesRate(current)) return;
      previousRate = mode === 'adaptive' ? 1 : current;
      previousPitch = video.preservesPitch;
    }
    video.preservesPitch = true;
    commandRate = player.getPlaybackRate();
    // Record ownership before the native write: a ratechange can arrive during or after it.
    ownedRate = rate;
    acknowledgementUntil = now + 2_000;
    setNativeRate(rate);
  };

  const sample = (): void => {
    if (disposed || writing) return;
    try {
      if (!attached() || player.getDuration() !== Infinity) {
        relinquish(true);
        reset();
        return;
      }
      if (isRefreshingStream(video)) {
        reset();
        return;
      }
      if (interrupted) {
        if (mode !== 'adaptive' || !matchesRate(1)) return;
        interrupted = false;
      }
      const now = performance.now();
      if (ownedRate !== null && !matchesRate(ownedRate)) {
        if (now < acknowledgementUntil) return;
        // Yield to another speed control. A native reset to normal playback can settle and retry.
        relinquish(false);
        reset();
        interrupted = mode !== 'adaptive' || !matchesRate(1);
        return;
      }
      if (mode !== 'adaptive') {
        writeRate(Number(mode), now);
        return;
      }
      if (pageDocument.hidden || video.paused || video.seeking || video.ended || video.error || video.readyState < 3) {
        relinquish(true);
        reset();
        return;
      }
      if (applyingMode) {
        if (!matchesRate(1)) {
          writeRate(1, now);
          applyingMode = ownedRate === null;
          return;
        }
        applyingMode = false;
      }
      if (sampledAt && now - sampledAt < sampleInterval) return;
      const elapsed = sampledAt ? Math.min(1, (now - sampledAt) / 1_000) : 0;
      sampledAt = now;
      const position = video.currentTime;
      if (previousPosition === null || position <= previousPosition + 0.01) {
        previousPosition = position;
        stableSince = null;
        catchingUp = false;
        relinquish(true);
        return;
      }
      previousPosition = position;
      const htmlBuffer = bufferedAhead(video);
      const bufferEnd = position + htmlBuffer;
      if (previousBufferEnd === null || bufferEnd > previousBufferEnd + 0.01) {
        if (lastArrival !== null) {
          deliveryGaps.push((now - lastArrival) / 1_000);
          if (deliveryGaps.length > 16) deliveryGaps.shift();
        }
        lastArrival = now;
        previousBufferEnd = bufferEnd;
      }
      stableSince ??= now;
      if (now - stableSince < settlingTime) return;

      const latency = player.getLiveLatency();
      const nativeBuffer = player.getBufferDuration();
      const buffer = Math.min(nativeBuffer, htmlBuffer);
      // Learn delivery cadence per player; sparse or late arrivals keep a larger safety reserve.
      const reserve =
        deliveryGaps.length >= 4 && lastArrival !== null
          ? Math.max(minimumBuffer, Math.max(...deliveryGaps) + 0.25, (now - lastArrival) / 1_000 + 0.25)
          : initialBuffer;
      if (!Number.isFinite(latency) || !Number.isFinite(buffer) || buffer <= reserve || latency < stopLatency) {
        catchingUp = false;
        behindSince = null;
        relinquish(true);
        return;
      }
      if (!catchingUp) {
        if (buffer < reserve + 0.3) {
          behindSince = null;
          return;
        }
        behindSince ??= now;
        if (now - behindSince < catchUpConfirmation) return;
      }
      if (ownedRate === null && !matchesRate(1)) return;
      catchingUp = true;
      const bufferRate = 1 + (buffer - reserve) / Math.max(1, reserve * 2);
      const desired = Math.min(maximumRate, bufferRate, 1 + (latency - targetLatency) / 1.5);
      const current = ownedRate ?? 1;
      const step = (maximumRate <= 1.03 ? 0.01 : 0.5) * elapsed;
      const next = Math.min(
        maximumRate,
        bufferRate,
        Math.max(1, current + Math.min(step, Math.max(-step, desired - current))),
      );
      writeRate(Math.round(next * 1_000) / 1_000, now);
    } catch {
      // A disposed or failing native player must not leave an active rate writer behind.
      try {
        relinquish(true);
      } catch {
        relinquish(false);
      }
      reset();
      interrupted = true;
    }
  };

  const suspend = (): void => {
    reset();
    try {
      if (mode === 'adaptive') relinquish(true);
    } catch {
      relinquish(false);
    }
  };

  const visibilityChanged = (): void => {
    suspend();
    if (!pageDocument.hidden) sample();
  };

  const refreshStarted = (): void => {
    reset();
    try {
      relinquish(true);
    } catch {
      relinquish(false);
    }
  };

  for (const event of ['timeupdate', 'playing', 'canplay', 'ratechange']) {
    video.addEventListener(event, sample, { signal: listeners.signal, passive: true });
  }
  for (const event of ['pause', 'waiting', 'stalled', 'seeking', 'emptied', 'ended', 'error']) {
    video.addEventListener(event, suspend, { signal: listeners.signal, passive: true });
  }
  pageDocument.addEventListener('visibilitychange', visibilityChanged, { signal: listeners.signal });
  video.addEventListener(streamRefreshEvent, refreshStarted, { signal: listeners.signal });
  pageDocument.defaultView?.addEventListener('pagehide', suspend, { signal: listeners.signal });

  return {
    configure(nextMode: AdaptiveSpeedMode, strength: number): void {
      if (disposed) return;
      if (nextMode !== mode || interrupted) {
        try {
          relinquish(true);
        } catch {
          relinquish(false);
        }
        reset();
        applyingMode = true;
      }
      mode = nextMode;
      maximumRate = strength <= 1 ? 1.03 : Math.min(2, strength);
      interrupted = false;
      sample();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      listeners.abort();
      try {
        relinquish(true);
      } catch {
        relinquish(false);
      }
      reset();
    },
  };
}
