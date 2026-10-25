import { asRecord } from '~/common/objects';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

export interface AdaptiveSpeedPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  getPosition?: () => number;
  addEventListener?: (
    event: 'PlayerTimeUpdate' | 'PlayerBufferUpdate' | 'PlayerRebuffering',
    listener: () => void,
  ) => void;
  removeEventListener?: (
    event: 'PlayerTimeUpdate' | 'PlayerBufferUpdate' | 'PlayerRebuffering',
    listener: () => void,
  ) => void;
}

interface RateOwnership {
  rate: number;
  restoreRate: number;
  restorePitch: boolean;
  commandRate: number;
  pendingUntil: number;
}

interface PlaybackMeasurement {
  time: number;
  position: number;
  stableSince: number | null;
  bufferEnd: number | null;
  arrival: number | null;
  gaps: number[];
  behindSince: number | null;
}

const playbackRateTolerance = 0.002;

const catchUpConfig = {
  sampleInterval: 250,
  settlingTime: 3000,
  minimumBuffer: 0.6,
  initialBuffer: 1.2,
  targetLatency: 0.8,
  maximumTargetLatency: 1,
  targetRecoveryTime: 300000,
  startLatency: 0.95,
  stopLatency: 0.85,
  smoothMaximumRate: 1.06,
  catchUpConfirmation: 1000,
  latencyResponse: 2,
  rebufferProtection: 60000,
};

export function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getLiveLatency',
      'getBufferDuration',
      'getPlaybackRate',
      'setPlaybackRate',
    ].every((method) => typeof player[method] === 'function')
  );
}

function createNativePlaybackRate(video: HTMLVideoElement, player: AdaptiveSpeedPlayer) {
  let ownership: RateOwnership | null = null;
  let writing = false;
  const attached = (): boolean => video.isConnected && player.getHTMLVideoElement() === video;
  const matches = (rate: number): boolean =>
    Math.abs(player.getPlaybackRate() - rate) < playbackRateTolerance &&
    Math.abs(video.playbackRate - rate) < playbackRateTolerance;
  const setRate = (rate: number): void => {
    writing = true;
    try {
      player.setPlaybackRate(rate);
    } finally {
      writing = false;
    }
  };

  return {
    get rate(): number | null {
      return ownership?.rate ?? null;
    },
    get writing(): boolean {
      return writing;
    },
    attached,
    matches,
    pending: (now: number): boolean => ownership !== null && now < ownership.pendingUntil,
    write(rate: number, now: number, adaptive: boolean): void {
      if (ownership && Math.abs(ownership.rate - rate) < playbackRateTolerance) return;
      const current = player.getPlaybackRate();
      if (!ownership) {
        if (!Number.isFinite(current) || !matches(current)) return;
        ownership = {
          rate,
          restoreRate: adaptive ? 1 : current,
          restorePitch: video.preservesPitch,
          commandRate: current,
          pendingUntil: 0,
        };
      }
      video.preservesPitch = true;
      ownership.rate = rate;
      ownership.commandRate = current;
      ownership.pendingUntil = now + 2000;
      setRate(rate);
    },
    release(restore: boolean): void {
      const owned = ownership;
      ownership = null;
      if (!owned) return;
      const pending = performance.now() < owned.pendingUntil;
      try {
        if (
          restore &&
          attached() &&
          !isRefreshingStream(video) &&
          (Math.abs(player.getPlaybackRate() - owned.rate) < playbackRateTolerance ||
            (pending && Math.abs(player.getPlaybackRate() - owned.commandRate) < playbackRateTolerance)) &&
          (pending || Math.abs(video.playbackRate - owned.rate) < playbackRateTolerance) &&
          !matches(owned.restoreRate)
        ) {
          setRate(owned.restoreRate);
        }
      } finally {
        video.preservesPitch = owned.restorePitch;
      }
    },
  };
}

function bufferedAhead(video: HTMLVideoElement): number {
  for (let index = 0; index < video.buffered.length; index += 1) {
    if (video.buffered.start(index) <= video.currentTime && video.currentTime <= video.buffered.end(index)) {
      return video.buffered.end(index) - video.currentTime;
    }
  }
  return 0;
}

function recordBufferArrival(measurement: PlaybackMeasurement, bufferEnd: number, now: number): void {
  if (measurement.bufferEnd !== null && bufferEnd <= measurement.bufferEnd + 0.01) return;
  if (measurement.arrival !== null) {
    measurement.gaps.push((now - measurement.arrival) / 1000);
    if (measurement.gaps.length > 16) measurement.gaps.shift();
  }
  measurement.arrival = now;
  measurement.bufferEnd = bufferEnd;
}

function bufferReserve(measurement: PlaybackMeasurement, now: number): number {
  if (measurement.gaps.length < 4 || measurement.arrival === null) return catchUpConfig.initialBuffer;
  const gaps = measurement.gaps.toSorted((left, right) => left - right);
  const typicalGap = gaps[Math.floor(gaps.length / 2)];
  const currentGap = (now - measurement.arrival) / 1000;
  return Math.max(catchUpConfig.minimumBuffer, typicalGap + 0.25, currentGap + 0.25);
}

export function createAdaptiveSpeedController(video: HTMLVideoElement, player: AdaptiveSpeedPlayer) {
  const pageDocument = video.ownerDocument;
  const listeners = new AbortController();
  const playback = {
    mode: 'adaptive' as PlaybackMode,
    maximumRate: catchUpConfig.smoothMaximumRate,
    phase: 'starting' as 'starting' | 'running' | 'interrupted',
    protectedBuffer: catchUpConfig.minimumBuffer,
    lastRebuffer: -Infinity,
    targetLatency: catchUpConfig.targetLatency,
    healthyTime: 0,
    hasPlayed: false,
  };
  let measurement: PlaybackMeasurement | null = null;
  const rates = createNativePlaybackRate(video, player);
  const writeRate = (rate: number, now: number): void => rates.write(rate, now, playback.mode === 'adaptive');
  const safeRelease = (): void => {
    try {
      rates.release(true);
    } catch {
      rates.release(false);
    }
  };

  const reset = (): void => {
    rates.release(true);
    measurement = null;
  };

  const catchUp = (
    sample: PlaybackMeasurement,
    latency: number,
    buffer: number,
    now: number,
    elapsed: number,
  ): void => {
    const catchingUp = rates.rate !== null && rates.rate > 1 + playbackRateTolerance;
    const reserve = Math.max(playback.protectedBuffer, bufferReserve(sample, now));
    if (!Number.isFinite(latency) || !Number.isFinite(buffer) || buffer <= reserve) {
      sample.behindSince = null;
      rates.release(true);
      return;
    }
    if (playback.targetLatency > catchUpConfig.targetLatency && (rates.rate !== null || rates.matches(1))) {
      playback.healthyTime += elapsed * 1000;
      if (playback.healthyTime >= catchUpConfig.targetRecoveryTime) {
        playback.targetLatency = Math.max(
          catchUpConfig.targetLatency,
          Math.round((playback.targetLatency - 0.05) * 100) / 100,
        );
        playback.healthyTime = 0;
      }
    }
    const latencyMargin = playback.targetLatency - catchUpConfig.targetLatency;
    const behind = latency >= (catchingUp ? catchUpConfig.stopLatency : catchUpConfig.startLatency) + latencyMargin;
    if (!behind) sample.behindSince = null;
    if (!catchingUp) {
      if (!behind) {
        rates.release(true);
        return;
      }
      sample.behindSince ??= now;
      if (buffer < reserve + 0.3 || now - sample.behindSince < catchUpConfig.catchUpConfirmation) return;
    }
    if (rates.rate === null && !rates.matches(1)) return;
    const bufferRate = 1 + (buffer - reserve) / Math.max(1, reserve * 2);
    const desired = behind
      ? Math.min(
          playback.maximumRate,
          bufferRate,
          1 + (latency - playback.targetLatency) / catchUpConfig.latencyResponse,
        )
      : 1;
    const current = rates.rate ?? 1;
    const step = (playback.maximumRate <= catchUpConfig.smoothMaximumRate ? 0.02 : 0.5) * elapsed;
    const next = Math.min(desired, current + step);
    writeRate(Math.round(next * 1000) / 1000, now);
  };

  const sample = (): void => {
    if (listeners.signal.aborted || rates.writing) return;
    try {
      if (!rates.attached() || player.getDuration() !== Infinity) {
        reset();
        return;
      }
      if (isRefreshingStream(video)) {
        measurement = null;
        return;
      }
      if (playback.phase === 'interrupted') {
        if (playback.mode !== 'adaptive' || !rates.matches(1)) return;
        playback.phase = 'running';
      }
      const now = performance.now();
      if (playback.mode === 'adaptive' && rates.rate !== null && rates.rate > 1 + playbackRateTolerance) {
        const nativeBuffer = player.getBufferDuration();
        const htmlBuffer = pageDocument.hidden ? nativeBuffer : bufferedAhead(video);
        const position =
          pageDocument.hidden && typeof player.getPosition === 'function' ? player.getPosition() : video.currentTime;
        if (
          measurement &&
          Number.isFinite(position) &&
          Number.isFinite(htmlBuffer) &&
          position >= measurement.position - 0.01
        ) {
          recordBufferArrival(measurement, position + htmlBuffer, now);
        }
        const reserve = Math.max(
          playback.protectedBuffer,
          measurement ? bufferReserve(measurement, now) : catchUpConfig.initialBuffer,
        );
        const buffer = Math.min(nativeBuffer, htmlBuffer);
        if (
          video.paused ||
          video.seeking ||
          video.ended ||
          video.error ||
          video.readyState < 3 ||
          !Number.isFinite(buffer) ||
          buffer <= reserve
        ) {
          reset();
          return;
        }
      }
      if (rates.rate !== null && !rates.matches(rates.rate)) {
        if (rates.pending(now)) return;
        rates.release(false);
        measurement = null;
        playback.phase = playback.mode !== 'adaptive' || !rates.matches(1) ? 'interrupted' : 'running';
        return;
      }
      if (playback.mode !== 'adaptive') {
        writeRate(Number(playback.mode), now);
        return;
      }
      if (video.paused || video.seeking || video.ended || video.error || video.readyState < 3) {
        reset();
        return;
      }
      if (playback.phase === 'starting') {
        if (!rates.matches(1)) {
          writeRate(1, now);
          playback.phase = rates.rate !== null ? 'running' : 'starting';
          return;
        }
        playback.phase = 'running';
      }
      if (measurement && now - measurement.time < catchUpConfig.sampleInterval) return;
      const position =
        pageDocument.hidden && typeof player.getPosition === 'function' ? player.getPosition() : video.currentTime;
      if (!Number.isFinite(position)) {
        reset();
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
        rates.release(true);
        return;
      }
      if (position < measurement.position - 0.01) {
        reset();
        return;
      }
      const elapsed = Math.min(1, (now - measurement.time) / 1000);
      if (position <= measurement.position + 0.01) {
        if (now - measurement.time >= 1000) {
          measurement.stableSince = null;
          rates.release(true);
        }
        return;
      }
      measurement.time = now;
      measurement.position = position;
      playback.hasPlayed = true;
      if (now - playback.lastRebuffer > catchUpConfig.rebufferProtection) {
        playback.protectedBuffer = Math.max(catchUpConfig.minimumBuffer, playback.protectedBuffer - 0.02 * elapsed);
      }
      const htmlBuffer = pageDocument.hidden ? player.getBufferDuration() : bufferedAhead(video);
      recordBufferArrival(measurement, position + htmlBuffer, now);
      measurement.stableSince ??= now;
      if (now - measurement.stableSince < catchUpConfig.settlingTime) return;

      const latency = player.getLiveLatency();
      const nativeBuffer = player.getBufferDuration();
      catchUp(measurement, latency, Math.min(nativeBuffer, htmlBuffer), now, elapsed);
    } catch {
      safeRelease();
      measurement = null;
      playback.phase = 'interrupted';
    }
  };

  const suspend = (): void => {
    measurement = null;
    if (playback.mode === 'adaptive') safeRelease();
  };

  const refreshStarted = (): void => {
    measurement = null;
    safeRelease();
  };

  const rebuffer = (): void => {
    const now = performance.now();
    if (
      playback.mode === 'adaptive' &&
      !video.seeking &&
      !isRefreshingStream(video) &&
      now - playback.lastRebuffer >= catchUpConfig.settlingTime
    ) {
      playback.protectedBuffer = Math.min(catchUpConfig.initialBuffer, playback.protectedBuffer + 0.3);
      playback.lastRebuffer = now;
      let canLearn = playback.hasPlayed;
      if (canLearn && rates.rate === null) {
        try {
          canLearn = rates.matches(1);
        } catch {
          canLearn = false;
        }
      }
      if (canLearn) {
        playback.targetLatency = Math.min(
          catchUpConfig.maximumTargetLatency,
          Math.round((playback.targetLatency + 0.1) * 100) / 100,
        );
      }
      playback.healthyTime = 0;
    }
    suspend();
  };

  for (const event of ['timeupdate', 'playing', 'canplay', 'ratechange']) {
    video.addEventListener(event, sample, { signal: listeners.signal, passive: true });
  }
  for (const event of ['pause', 'stalled', 'seeking', 'emptied', 'ended', 'error']) {
    video.addEventListener(event, suspend, { signal: listeners.signal, passive: true });
  }
  video.addEventListener('waiting', rebuffer, { signal: listeners.signal, passive: true });
  pageDocument.addEventListener('visibilitychange', sample, { signal: listeners.signal });
  video.addEventListener(streamRefreshEvent, refreshStarted, { signal: listeners.signal });
  pageDocument.defaultView?.addEventListener('pagehide', suspend, { signal: listeners.signal });

  const nativeEvents = ['PlayerTimeUpdate', 'PlayerBufferUpdate', 'PlayerRebuffering'] as const;
  if (typeof player.addEventListener === 'function' && typeof player.removeEventListener === 'function') {
    for (const event of nativeEvents) player.addEventListener(event, event === 'PlayerRebuffering' ? rebuffer : sample);
    listeners.signal.addEventListener(
      'abort',
      (): void => {
        for (const event of nativeEvents)
          player.removeEventListener?.(event, event === 'PlayerRebuffering' ? rebuffer : sample);
      },
      { once: true },
    );
  }

  return {
    configure(nextMode: PlaybackMode, strength: number): void {
      if (listeners.signal.aborted) return;
      if (nextMode !== playback.mode || playback.phase === 'interrupted') {
        safeRelease();
        measurement = null;
        playback.phase = 'starting';
      }
      playback.mode = nextMode;
      playback.maximumRate = strength <= 1 ? catchUpConfig.smoothMaximumRate : Math.min(2, strength);
      sample();
    },
    dispose(): void {
      if (listeners.signal.aborted) return;
      listeners.abort();
      safeRelease();
      measurement = null;
    },
  };
}
