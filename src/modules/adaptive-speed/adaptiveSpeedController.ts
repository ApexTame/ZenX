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
  getPosition?: () => number;
  addEventListener?: (event: 'PlayerTimeUpdate' | 'PlayerBufferUpdate', listener: () => void) => void;
  removeEventListener?: (event: 'PlayerTimeUpdate' | 'PlayerBufferUpdate', listener: () => void) => void;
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
const startLatency = 0.95;
const stopLatency = 0.85;
const smoothMaximumRate = 1.06;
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
  const playback = {
    mode: 'adaptive' as AdaptiveSpeedMode,
    maximumRate: smoothMaximumRate,
    phase: 'starting' as 'starting' | 'running' | 'interrupted',
  };
  let ownership: {
    rate: number;
    restoreRate: number;
    restorePitch: boolean;
    commandRate: number;
    pendingUntil: number;
  } | null = null;
  let measurement: {
    time: number;
    position: number;
    stableSince: number | null;
    bufferEnd: number | null;
    arrival: number | null;
    gaps: number[];
    behindSince: number | null;
  } | null = null;
  let writing = false;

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
    const owned = ownership;
    ownership = null;
    if (!owned) return;
    const pending = performance.now() < owned.pendingUntil;
    try {
      if (
        restore &&
        attached() &&
        !isRefreshingStream(video) &&
        (Math.abs(player.getPlaybackRate() - owned.rate) < rateTolerance ||
          (pending && Math.abs(player.getPlaybackRate() - owned.commandRate) < rateTolerance)) &&
        (pending || Math.abs(video.playbackRate - owned.rate) < rateTolerance) &&
        !matchesRate(owned.restoreRate)
      ) {
        setNativeRate(owned.restoreRate);
      }
    } finally {
      video.preservesPitch = owned.restorePitch;
    }
  };

  const writeRate = (rate: number, now: number): void => {
    if (ownership && Math.abs(ownership.rate - rate) < rateTolerance) return;
    const current = player.getPlaybackRate();
    if (!ownership) {
      if (!Number.isFinite(current) || !matchesRate(current)) return;
      ownership = {
        rate,
        restoreRate: playback.mode === 'adaptive' ? 1 : current,
        restorePitch: video.preservesPitch,
        commandRate: current,
        pendingUntil: 0,
      };
    }
    video.preservesPitch = true;
    // Record ownership before the native write: a ratechange can arrive during or after it.
    ownership.rate = rate;
    ownership.commandRate = current;
    ownership.pendingUntil = now + 2_000;
    setNativeRate(rate);
  };

  const sample = (): void => {
    if (listeners.signal.aborted || writing) return;
    try {
      if (!attached() || player.getDuration() !== Infinity) {
        relinquish(true);
        measurement = null;
        return;
      }
      if (isRefreshingStream(video)) {
        measurement = null;
        return;
      }
      if (playback.phase === 'interrupted') {
        if (playback.mode !== 'adaptive' || !matchesRate(1)) return;
        playback.phase = 'running';
      }
      const now = performance.now();
      if (ownership && !matchesRate(ownership.rate)) {
        if (now < ownership.pendingUntil) return;
        // Yield to another speed control. A native reset to normal playback can settle and retry.
        relinquish(false);
        measurement = null;
        playback.phase = playback.mode !== 'adaptive' || !matchesRate(1) ? 'interrupted' : 'running';
        return;
      }
      if (playback.mode !== 'adaptive') {
        writeRate(Number(playback.mode), now);
        return;
      }
      if (video.paused || video.seeking || video.ended || video.error || video.readyState < 3) {
        relinquish(true);
        measurement = null;
        return;
      }
      if (playback.phase === 'starting') {
        if (!matchesRate(1)) {
          writeRate(1, now);
          playback.phase = ownership ? 'running' : 'starting';
          return;
        }
        playback.phase = 'running';
      }
      if (measurement && now - measurement.time < sampleInterval) return;
      const position =
        pageDocument.hidden && typeof player.getPosition === 'function' ? player.getPosition() : video.currentTime;
      if (!Number.isFinite(position)) {
        relinquish(true);
        measurement = null;
        return;
      }
      if (!measurement) {
        measurement = {
          time: now,
          position,
          stableSince: null,
          bufferEnd: null,
          arrival: null,
          gaps: [],
          behindSince: null,
        };
        relinquish(true);
        return;
      }
      if (position < measurement.position - 0.01) {
        // A native live timeline can restart without a DOM seeking event.
        relinquish(true);
        measurement = null;
        return;
      }
      const elapsed = Math.min(1, (now - measurement.time) / 1_000);
      if (position <= measurement.position + 0.01) {
        // A native rate acknowledgement can precede its updated playback position.
        if (now - measurement.time >= 1_000) {
          measurement.stableSince = null;
          relinquish(true);
        }
        return;
      }
      measurement.time = now;
      measurement.position = position;
      // Background browsers may stop updating the rendered video track; IVS still owns playback.
      const htmlBuffer = pageDocument.hidden ? player.getBufferDuration() : bufferedAhead(video);
      const bufferEnd = position + htmlBuffer;
      if (measurement.bufferEnd === null || bufferEnd > measurement.bufferEnd + 0.01) {
        if (measurement.arrival !== null) {
          measurement.gaps.push((now - measurement.arrival) / 1_000);
          if (measurement.gaps.length > 16) measurement.gaps.shift();
        }
        measurement.arrival = now;
        measurement.bufferEnd = bufferEnd;
      }
      measurement.stableSince ??= now;
      if (now - measurement.stableSince < settlingTime) return;

      const latency = player.getLiveLatency();
      const nativeBuffer = player.getBufferDuration();
      const buffer = Math.min(nativeBuffer, htmlBuffer);
      // Use typical delivery cadence; one late arrival must not hold back later healthy playback.
      const catchingUp = ownership !== null && ownership.rate > 1 + rateTolerance;
      const reserve =
        measurement.gaps.length >= 4 && measurement.arrival !== null
          ? Math.max(
              minimumBuffer,
              measurement.gaps.toSorted((left, right) => left - right)[Math.floor(measurement.gaps.length / 2)] + 0.25,
              (now - measurement.arrival) / 1_000 + 0.25,
            )
          : initialBuffer;
      if (!Number.isFinite(latency) || !Number.isFinite(buffer) || buffer <= reserve) {
        measurement.behindSince = null;
        relinquish(true);
        return;
      }
      const behind = latency >= (catchingUp ? stopLatency : startLatency);
      if (!behind) measurement.behindSince = null;
      if (!catchingUp) {
        if (!behind) {
          relinquish(true);
          return;
        }
        measurement.behindSince ??= now;
        // Wait for headroom before restarting, rather than chasing each buffer arrival.
        if (buffer < reserve + 0.3 || now - measurement.behindSince < catchUpConfirmation) return;
      }
      if (!ownership && !matchesRate(1)) return;
      const bufferRate = 1 + (buffer - reserve) / Math.max(1, reserve * 2);
      const desired = behind ? Math.min(playback.maximumRate, bufferRate, 1 + (latency - targetLatency) / 1.5) : 1;
      const current = ownership?.rate ?? 1;
      const step = (playback.maximumRate <= smoothMaximumRate ? 0.02 : 0.5) * elapsed;
      // Buffer safety can bypass the ramp; reaching live should ease back to normal.
      const next = Math.min(
        playback.maximumRate,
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
      measurement = null;
      playback.phase = 'interrupted';
    }
  };

  const suspend = (): void => {
    measurement = null;
    try {
      if (playback.mode === 'adaptive') relinquish(true);
    } catch {
      relinquish(false);
    }
  };

  const refreshStarted = (): void => {
    measurement = null;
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
  pageDocument.addEventListener('visibilitychange', sample, { signal: listeners.signal });
  video.addEventListener(streamRefreshEvent, refreshStarted, { signal: listeners.signal });
  pageDocument.defaultView?.addEventListener('pagehide', suspend, { signal: listeners.signal });

  const nativeEvents = ['PlayerTimeUpdate', 'PlayerBufferUpdate'] as const;
  const sampleInBackground = (): void => {
    if (pageDocument.hidden) sample();
  };
  if (typeof player.addEventListener === 'function' && typeof player.removeEventListener === 'function') {
    for (const event of nativeEvents) player.addEventListener(event, sampleInBackground);
    listeners.signal.addEventListener(
      'abort',
      (): void => {
        for (const event of nativeEvents) player.removeEventListener?.(event, sampleInBackground);
      },
      { once: true },
    );
  }

  return {
    configure(nextMode: AdaptiveSpeedMode, strength: number): void {
      if (listeners.signal.aborted) return;
      if (nextMode !== playback.mode || playback.phase === 'interrupted') {
        try {
          relinquish(true);
        } catch {
          relinquish(false);
        }
        measurement = null;
        playback.phase = 'starting';
      }
      playback.mode = nextMode;
      playback.maximumRate = strength <= 1 ? smoothMaximumRate : Math.min(2, strength);
      sample();
    },
    dispose(): void {
      if (listeners.signal.aborted) return;
      listeners.abort();
      try {
        relinquish(true);
      } catch {
        relinquish(false);
      }
      measurement = null;
    },
  };
}
