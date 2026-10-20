import { asRecord } from '~/common/objects';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';

export interface AdaptiveSpeedPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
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
    ['getHTMLVideoElement', 'getDuration', 'getBufferDuration', 'getPlaybackRate', 'setPlaybackRate'].every(
      (name) => typeof candidate[name] === 'function',
    )
  );
}

export const defaultCatchUpStrength = 1.25;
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
    maximumRate: defaultCatchUpStrength,
    phase: 'starting' as 'starting' | 'running' | 'recovering' | 'interrupted',
    deliveryGap: 0,
    minimumGap: 0,
    recoveredAt: 0,
    interruptedAt: null as number | null,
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
        (player.getPlaybackRate() !== owned.restoreRate || video.playbackRate !== owned.restoreRate)
      ) {
        setNativeRate(owned.restoreRate);
      }
    } finally {
      video.preservesPitch = owned.restorePitch;
    }
  };

  const writeRate = (rate: number, now: number): void => {
    if (ownership && (ownership.rate === rate || (rate !== 1 && Math.abs(ownership.rate - rate) < rateTolerance)))
      return;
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
        if (playback.mode !== 'adaptive' || !matchesRate(1)) playback.phase = 'interrupted';
        else if (playback.phase !== 'recovering') playback.phase = 'running';
        return;
      }
      if (playback.mode !== 'adaptive') {
        writeRate(Number(playback.mode), now);
        return;
      }
      if (playback.interruptedAt !== null && video.readyState >= 3 && !video.seeking && !video.error) {
        const gap = (now - playback.interruptedAt) / 1_000;
        // Learn completed short interruptions; a full source outage is not its packet cadence.
        if (gap <= 3) playback.minimumGap = Math.max(playback.minimumGap, gap * 1.25);
        playback.interruptedAt = null;
      }
      if (video.paused || video.seeking || video.ended || video.error || video.readyState < 3) {
        suspend();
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
      if (!ownership && !matchesRate(1)) return;
      if (measurement && now - measurement.time < 100) return;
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
        if (playback.phase === 'recovering') writeRate(0.98, now);
        else relinquish(true);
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
      if (now - measurement.stableSince < 3_000 || measurement.gaps.length < 4 || measurement.arrival === null) {
        if (playback.phase === 'recovering') writeRate(0.98, now);
        return;
      }

      const nativeBuffer = player.getBufferDuration();
      const buffer = Math.min(nativeBuffer, htmlBuffer);
      const cadence = measurement.gaps.toSorted((left, right) => left - right)[Math.floor(measurement.gaps.length / 2)];
      const latestGap = Math.max(...measurement.gaps);
      // Renew backoff for recurring late deliveries; ease it only after a minute of healthy delivery.
      if (playback.minimumGap > 0) {
        if (latestGap > cadence * 2) {
          playback.minimumGap = Math.max(playback.minimumGap, latestGap * 1.25);
          playback.recoveredAt = now;
        } else if (now - playback.recoveredAt > 60_000) {
          playback.minimumGap *= Math.exp(-elapsed / 300);
        }
      }
      playback.deliveryGap = Math.max(latestGap, playback.minimumGap, playback.deliveryGap * Math.exp(-elapsed / 300));
      const reserve = playback.deliveryGap + Math.max(cadence, (now - measurement.arrival) / 1_000);
      const catchingUp = ownership !== null && ownership.rate > 1 + rateTolerance;
      if (playback.phase === 'recovering' && Number.isFinite(buffer)) {
        // Normal speed cannot rebuild a drained buffer while data arrives at normal speed.
        measurement.behindSince = null;
        if (buffer < reserve + cadence) {
          writeRate(0.98, now);
        } else {
          writeRate(1, now);
          playback.phase = 'running';
        }
        return;
      }
      if (!Number.isFinite(buffer) || buffer <= reserve) {
        measurement.behindSince = null;
        relinquish(true);
        return;
      }
      if (!catchingUp) {
        if (buffer < reserve + cadence / 2) {
          measurement.behindSince = null;
          relinquish(true);
          return;
        }
        measurement.behindSince ??= now;
        // Wait for headroom before restarting, rather than chasing each buffer arrival.
        if (now - measurement.behindSince < 1_000) return;
      }
      const current = ownership?.rate ?? 1;
      const step = (playback.maximumRate <= defaultCatchUpStrength ? 0.1 : 0.5) * elapsed;
      // Leave enough buffer to slow back to normal before consuming the reserve.
      const desired = Math.min(
        playback.maximumRate,
        1 + (buffer - reserve) / (reserve * 2),
        1 + Math.sqrt(step * step + (2 * step * (buffer - reserve)) / elapsed) - step,
      );
      // Buffer safety can bypass the ramp; normal completion should ease back to 1x.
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

  const suspend = (event?: Event): void => {
    try {
      if (
        measurement?.arrival != null &&
        (pageDocument.hidden ? player.getBufferDuration() : bufferedAhead(video)) <=
          Math.max(playback.deliveryGap, 0.01) &&
        (event?.type === 'waiting' ||
          event?.type === 'stalled' ||
          (video.readyState < 3 && !video.paused && !video.seeking && !video.ended))
      ) {
        // Keep learned backoff through native recovery; only a new stream gets a fresh controller.
        playback.deliveryGap = Math.max(playback.deliveryGap, (performance.now() - measurement.arrival) / 1_000);
        playback.interruptedAt ??= measurement.arrival;
        playback.recoveredAt = performance.now();
        playback.phase = 'recovering';
      }
      measurement = null;
      if (playback.mode === 'adaptive') relinquish(true);
    } catch {
      measurement = null;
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

  // Firefox can report newly buffered data between playback updates.
  for (const event of ['timeupdate', 'progress', 'playing', 'canplay', 'ratechange']) {
    video.addEventListener(event, sample, { signal: listeners.signal, passive: true });
  }
  for (const event of ['pause', 'waiting', 'stalled', 'seeking', 'emptied', 'ended', 'error']) {
    video.addEventListener(event, suspend, { signal: listeners.signal, passive: true });
  }
  pageDocument.addEventListener('visibilitychange', sample, { signal: listeners.signal });
  video.addEventListener(streamRefreshEvent, refreshStarted, { signal: listeners.signal });
  pageDocument.defaultView?.addEventListener('pagehide', suspend, { signal: listeners.signal });

  const nativeEvents = ['PlayerTimeUpdate', 'PlayerBufferUpdate'] as const;
  if (typeof player.addEventListener === 'function' && typeof player.removeEventListener === 'function') {
    for (const event of nativeEvents) player.addEventListener(event, sample);
    listeners.signal.addEventListener(
      'abort',
      (): void => {
        for (const event of nativeEvents) player.removeEventListener?.(event, sample);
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
      playback.maximumRate = strength <= 1 ? 1.06 : Math.min(2, strength);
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
