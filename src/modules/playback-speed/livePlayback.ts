import { asRecord } from '~/common/objects';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';
import type { PlaybackPreferences } from '~/modules/playback-speed/playbackPreferences';

export interface LivePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getPosition: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (speed: number) => void;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

export function isLivePlayer(value: unknown): value is LivePlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getPosition',
      'getLiveLatency',
      'getBufferDuration',
      'getPlaybackRate',
      'setPlaybackRate',
      'addEventListener',
      'removeEventListener',
    ].every((method) => typeof player[method] === 'function')
  );
}

interface Delivery {
  at: number;
  position: number;
  edge: number;
  arrival: number;
  interval: number;
  jitter: number;
  count: number;
}

interface RateCommand {
  value: number;
  known: { value: number; at: number }[];
  at: number;
  restore: number;
  pitch: boolean;
}

function availableVideo(video: HTMLVideoElement): number {
  for (let range = video.buffered.length - 1; range >= 0; range -= 1) {
    if (video.currentTime >= video.buffered.start(range) && video.currentTime <= video.buffered.end(range)) {
      return video.buffered.end(range) - video.currentTime;
    }
  }
  return 0;
}

const closeTo = (left: number, right: number): boolean => Math.abs(left - right) < 0.0001;

export function manageLivePlayback(video: HTMLVideoElement, player: LivePlayer, preferences: PlaybackPreferences) {
  const lifetime = new AbortController();
  const isFirefox = /Firefox\//.test(video.ownerDocument.defaultView?.navigator.userAgent ?? '');
  const bufferFloor = isFirefox ? 0.4 : 0.08;
  const adjustmentInterval = isFirefox ? 3_000 : 250;
  const state = {
    delivery: null as Delivery | null,
    command: null as RateCommand | null,
    mode: preferences.mode,
    ceiling: 2,
    floor: bufferFloor,
    margin: bufferFloor,
    lastDelay: 0,
    refilling: false,
    recoveryUntil: 0,
    external: false,
    writing: false,
    response: 0.05,
    watchdog: 0,
  };

  const release = (): void => {
    clearTimeout(state.watchdog);
    const command = state.command;
    state.command = null;
    if (!command) return;
    state.writing = true;
    try {
      const rate = player.getPlaybackRate();
      if (command.known.some((owned) => closeTo(rate, owned.value))) player.setPlaybackRate(command.restore);
    } finally {
      video.preservesPitch = command.pitch;
      state.writing = false;
    }
  };

  const requestSpeed = (speed: number, now: number): void => {
    if (isFirefox) speed = Math.fround(speed);
    const rate = player.getPlaybackRate();
    const command = state.command;
    if (command) {
      if (!command.known.some((owned) => closeTo(rate, owned.value))) {
        state.command = null;
        video.preservesPitch = command.pitch;
        state.external = !closeTo(rate, 1);
        return;
      }
      const applied = command.known.findLast((owned) => closeTo(rate, owned.value) && owned.at > 0);
      if (applied && closeTo(video.playbackRate, applied.value)) {
        if (state.delivery && now - state.delivery.at < 500) {
          state.response = Math.max(state.response, (now - applied.at) / 1_000);
        }
        applied.at = 0;
      }
      if (closeTo(rate, command.value) && closeTo(video.playbackRate, command.value)) {
        if (speed !== 1 && now - command.at < (preferences.mode === 'adaptive' ? adjustmentInterval : 250)) return;
      } else if (now - command.at < 1_500 && !(speed === 1 && command.value !== 1)) return;
    }
    if (preferences.mode === 'adaptive' && speed !== 1 && Math.abs(speed - rate) < (isFirefox ? 0.025 : 0.005)) return;
    if (
      (speed === 1
        ? rate === 1 && video.playbackRate === 1
        : closeTo(rate, speed) && closeTo(video.playbackRate, speed)) &&
      (!command || closeTo(command.value, speed))
    )
      return;
    if (!command && preferences.mode === 'adaptive' && !closeTo(rate, 1)) return;
    state.command = {
      value: speed,
      known: [...(command?.known ?? [{ value: rate, at: 0 }]), { value: speed, at: now }].slice(-16),
      at: now,
      restore: command?.restore ?? (preferences.mode === 'adaptive' ? 1 : rate),
      pitch: command?.pitch ?? video.preservesPitch,
    };
    state.writing = true;
    try {
      video.preservesPitch = true;
      player.setPlaybackRate(speed);
    } finally {
      state.writing = false;
    }
  };

  const update = (event?: Event): void => {
    if (lifetime.signal.aborted || state.writing) return;
    try {
      if (!video.isConnected || player.getHTMLVideoElement() !== video || player.getDuration() !== Infinity) {
        release();
        return;
      }
      if (isRefreshingStream(video)) return;
      if (state.mode !== preferences.mode) {
        clearTimeout(state.watchdog);
        state.mode = preferences.mode;
        state.delivery = null;
        state.external = false;
      }
      const now = performance.now();
      if (isFirefox && event?.type === 'playing' && state.refilling) state.recoveryUntil = now + 3_000;
      if (video.paused || video.seeking || video.ended || video.error || video.readyState < 3) {
        if (state.command && preferences.mode === 'adaptive') requestSpeed(1, now);
        if (!state.refilling || preferences.mode !== 'adaptive' || video.seeking || video.ended || video.error) return;
      }
      if (state.external && (preferences.mode !== 'adaptive' || !closeTo(player.getPlaybackRate(), 1))) return;
      state.external = false;
      if (preferences.mode !== 'adaptive') {
        requestSpeed(Number(preferences.mode), now);
        return;
      }
      if (now < state.recoveryUntil) {
        requestSpeed(1, now);
        return;
      }
      const position = video.ownerDocument.hidden ? player.getPosition() : video.currentTime;
      const buffer = video.ownerDocument.hidden
        ? player.getBufferDuration()
        : Math.min(player.getBufferDuration(), availableVideo(video));
      const latency = player.getLiveLatency();
      if (![position, buffer, latency].every(Number.isFinite)) return;
      const delivery = state.delivery;
      if (!delivery || now - delivery.at > 1_500 || position < delivery.position) {
        state.command?.known.forEach((owned) => {
          owned.at = 0;
        });
        state.delivery = {
          at: now,
          position,
          edge: position + buffer,
          arrival: now,
          interval: 0.1,
          jitter: 0,
          count: 0,
        };
        requestSpeed(1, now);
        return;
      }
      const elapsed = (now - delivery.at) / 1_000;
      if (elapsed < 0.04) return;
      if (position + buffer > delivery.edge + 0.005) {
        const interval = (now - delivery.arrival) / 1_000;
        const lowBuffer = delivery.edge - position < delivery.interval + state.floor;
        if (delivery.count >= 6 && lowBuffer) {
          if (interval > delivery.interval + delivery.jitter * 2 + (state.refilling ? 0 : elapsed))
            state.lastDelay = now;
          state.margin = Math.max(state.margin, interval - delivery.interval - (state.refilling ? 0 : elapsed) + 0.08);
        }
        if (interval < delivery.interval || lowBuffer) {
          delivery.jitter += (Math.abs(interval - delivery.interval) - delivery.jitter) * 0.2;
          delivery.interval += (interval - delivery.interval) * 0.2;
        }
        delivery.arrival = now;
        delivery.edge = position + buffer;
        delivery.count += 1;
      }
      delivery.at = now;
      if (position <= delivery.position) {
        if (state.command && now - state.command.at > 500) requestSpeed(1, now);
        return;
      }
      delivery.position = position;
      if (video.paused || video.readyState < 3) return;
      if (delivery.count < 6) return;
      const settlingTime = isFirefox ? 15 : 60;
      const decay = now - state.lastDelay > settlingTime * 1_000 ? Math.exp(-elapsed / settlingTime) : 1;
      if (isFirefox) state.floor = Math.max(bufferFloor, state.floor * decay);
      state.margin = Math.max(state.floor, state.margin * decay);
      const runway = Math.max(
        delivery.interval,
        delivery.interval + delivery.jitter * 2 - (now - delivery.arrival) / 1_000,
      );
      const response = state.response + (isFirefox ? adjustmentInterval / 1_000 : 0);
      const braking = Math.max(0, player.getPlaybackRate() - 1) * state.response;
      const surplus = Math.max(0, Math.min(buffer - runway - state.margin - braking, latency - 0.8));
      if (state.refilling) {
        if (buffer < runway + state.margin) {
          requestSpeed(1, now);
          return;
        }
        state.refilling = false;
      }
      const current = state.command?.value ?? 1;
      const canCatchUp = !isFirefox || current > 1 || surplus >= 0.15;
      const desired = canCatchUp
        ? 1 + Math.min(preferences.strength - 1, state.ceiling - 1, surplus / (2 + response))
        : 1;
      const rampElapsed = state.command ? Math.min(1, (now - state.command.at) / 1_000) : elapsed;
      const speed = Math.min(
        1 + surplus / (0.5 + response),
        current + (desired - current) * (1 - Math.exp(-rampElapsed / 0.5)),
      );
      requestSpeed(Math.round(speed * 1_000) / 1_000, now);
      clearTimeout(state.watchdog);
      if (state.command && state.command.value > 1) {
        state.watchdog = window.setTimeout(
          () => {
            if (preferences.mode !== 'adaptive' || lifetime.signal.aborted) return;
            state.delivery = null;
            try {
              requestSpeed(1, performance.now());
            } catch {
              state.command = null;
            }
          },
          Math.max(250, ((buffer - runway - state.margin) / (Math.max(speed, player.getPlaybackRate()) - 1)) * 500),
        );
      }
    } catch {
      state.delivery = null;
      try {
        release();
      } catch {
        state.command = null;
      }
    }
  };

  const interrupt = (event: Event): void => {
    clearTimeout(state.watchdog);
    try {
      if (isFirefox && event.type === 'waiting') {
        state.lastDelay = performance.now();
        state.recoveryUntil = state.lastDelay + 3_000;
      }
      if (event.type === 'waiting' && preferences.mode === 'adaptive' && !state.refilling) {
        const command = state.command;
        const speed = Math.max(
          player.getPlaybackRate(),
          command?.value ?? 1,
          command?.value === 1 && performance.now() - command.at < 1_500 ? (command.known.at(-2)?.value ?? 1) : 1,
        );
        const buffer = video.ownerDocument.hidden
          ? player.getBufferDuration()
          : Math.min(player.getBufferDuration(), availableVideo(video));
        if (
          buffer > 0.2 &&
          speed <= 1.1 &&
          closeTo(player.getPlaybackRate(), 1) &&
          state.delivery &&
          state.delivery.count >= 6
        ) {
          state.floor = Math.max(state.floor, buffer + 0.05);
        }
        if (buffer > 0.2 && command && speed > 1.1) {
          state.ceiling = Math.min(state.ceiling, Math.max(1.1, 1 + (speed - 1) / 2));
        } else state.margin = Math.max(state.margin, Math.min(1, state.margin * 2));
        state.refilling = true;
      }
      if (event.type !== 'waiting' && !(event.type === 'pause' && state.refilling)) state.delivery = null;
      if (event.type === streamRefreshEvent) release();
      else if (preferences.mode === 'adaptive') requestSpeed(1, performance.now());
    } catch {
      state.command = null;
    }
  };

  const rebuffer = (): void => interrupt(new Event('waiting'));

  for (const event of ['timeupdate', 'progress', 'canplay', 'playing', 'ratechange']) {
    video.addEventListener(event, update, { signal: lifetime.signal });
  }
  for (const event of ['waiting', 'pause', 'seeking', 'emptied', 'ended', 'error', streamRefreshEvent]) {
    video.addEventListener(event, interrupt, { signal: lifetime.signal });
  }
  video.ownerDocument.addEventListener('visibilitychange', update, { signal: lifetime.signal });
  for (const event of ['PlayerTimeUpdate', 'PlayerBufferUpdate']) player.addEventListener(event, update);
  player.addEventListener('PlayerRebuffering', rebuffer);

  return {
    update,
    dispose(): void {
      lifetime.abort();
      for (const event of ['PlayerTimeUpdate', 'PlayerBufferUpdate']) player.removeEventListener(event, update);
      player.removeEventListener('PlayerRebuffering', rebuffer);
      try {
        release();
      } catch {
        state.command = null;
      }
    },
  };
}
