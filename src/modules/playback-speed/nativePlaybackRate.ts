import type { PlaybackPlayer } from '~/modules/playback-speed/player';
import { isRefreshingStream } from '~/modules/refresh-stream/refreshStreamState';

interface OwnedRate {
  target: number;
  previous: number[];
  original: number;
  pitch: boolean;
  until: number;
  adaptive: boolean;
}

const sameRate = (actual: number, expected: number): boolean =>
  expected === 1 ? actual === 1 : Math.fround(actual) === Math.fround(expected);

export function createNativePlaybackRate(video: HTMLVideoElement, player: PlaybackPlayer, refreshing = false) {
  let owned: OwnedRate | null = null;
  let writing = false;
  let restoring = false;
  let restoreReady = false;
  let attempts = 0;
  let failures = 0;
  let waitUntil = 0;
  let queued = false;
  let disposed = false;
  let recent: { rate: number; until: number }[] = [];
  let retry: ReturnType<typeof setTimeout> | null = null;
  const available = (): boolean =>
    video.isConnected && player.getHTMLVideoElement() === video && (refreshing || !isRefreshingStream(video));
  const read = (): { native: number; video: number } => {
    const rates = { native: player.getPlaybackRate(), video: video.playbackRate };
    if (![rates.native, rates.video].every((rate) => Number.isFinite(rate) && rate > 0))
      throw Error('Playback rate unavailable');
    return rates;
  };
  const set = (rate: number): void => {
    writing = true;
    try {
      player.setPlaybackRate(Math.fround(rate));
    } finally {
      writing = false;
    }
  };
  const forget = (): void => {
    if (retry !== null) clearTimeout(retry);
    retry = null;
    const previous = owned;
    owned = null;
    restoring = false;
    restoreReady = false;
    attempts = 0;
    failures = 0;
    waitUntil = 0;
    queued = false;
    recent = [];
    if (previous) video.preservesPitch = previous.pitch;
  };
  const matches = (rates: { native: number; video: number }, target: number): boolean =>
    sameRate(rates.native, target) && sameRate(rates.video, target);
  const pendingRates = (command: OwnedRate, now: number): number[] =>
    restoring || now < command.until
      ? recent.filter((entry) => restoring || now < entry.until).map((entry) => entry.rate)
      : [];
  const belongs = (rates: { native: number; video: number }, command: OwnedRate): boolean => {
    const now = performance.now();
    const expected = [command.target, ...command.previous, ...pendingRates(command, now)];
    if (restoring || command.adaptive) expected.push(command.original);
    return [rates.native, rates.video].every((rate) => expected.some((target) => sameRate(rate, target)));
  };
  const poll = () => {
    const rates = read();
    const now = performance.now();
    const command = owned;
    const returnedToNeutral = Boolean(
      command?.adaptive &&
      command.target > 1 &&
      !command.previous.some((rate) => sameRate(rate, command.original)) &&
      [rates.native, rates.video].some((rate) => sameRate(rate, command.original)),
    );
    let external = false;
    if (owned && !restoring && matches(rates, owned.target)) {
      owned.previous = [owned.target];
      owned.until = 0;
    } else if (owned) {
      if (!belongs(rates, owned)) {
        forget();
        external = true;
      } else if (!restoring && now < owned.until) {
        const observed = [rates.native, rates.video].filter((rate) => !returnedToNeutral || rate !== 1);
        owned.previous = [...new Set([...owned.previous, ...observed])];
      }
    }
    return {
      target: owned?.target ?? null,
      active: Math.max(
        rates.native,
        rates.video,
        owned?.target ?? 0,
        ...(owned ? [...owned.previous, ...pendingRates(owned, now)] : []),
      ),
      ready: owned ? matches(rates, owned.target) : sameRate(rates.native, rates.video),
      pending: owned !== null && now < owned.until && !returnedToNeutral,
      neutral: rates.native === 1 && rates.video === 1,
      restoring,
      external,
    };
  };
  const restore = (final = false): void => {
    if (!owned || writing || disposed) return;
    const playable = !video.paused && !video.seeking && video.readyState >= 3;
    if (playable && !restoreReady) {
      attempts = 0;
      failures = 0;
    }
    restoreReady = playable;
    if (retry !== null) return;
    if (!restoring) {
      waitUntil = owned.until;
      recent = recent.filter((entry) => performance.now() < entry.until);
    }
    restoring = true;
    const canWrite = attempts < 3;
    try {
      if (!available()) return forget();
      const rates = read();
      failures = 0;
      if (!belongs(rates, owned)) return forget();
      const neutral = matches(rates, owned.original);
      if (neutral && performance.now() >= waitUntil) return forget();
      if (canWrite && (!neutral || !queued) && (attempts === 0 || playable || final)) {
        attempts += 1;
        queued = true;
        set(owned.original);
      }
      if (performance.now() >= waitUntil && matches(read(), owned.original)) forget();
    } catch {
      failures += 1;
    } finally {
      if (owned && ((canWrite && failures < 3 && playable) || performance.now() < waitUntil)) {
        retry = setTimeout(() => {
          retry = null;
          restore();
        }, 250);
      }
    }
  };

  return {
    poll,
    get writing(): boolean {
      return writing;
    },
    write(target: number, adaptive: boolean): boolean {
      if (disposed || restoring || !available() || !Number.isFinite(target) || target <= 0) return false;
      const rates = read();
      if (owned && !belongs(rates, owned)) {
        forget();
        return false;
      }
      if (owned && sameRate(owned.target, target)) return true;
      if (!owned) {
        if (!sameRate(rates.native, rates.video) || (adaptive && target > 1 && !matches(rates, 1))) return false;
        if (adaptive && target === 1 && matches(rates, 1)) return true;
        owned = {
          target,
          previous: [rates.native],
          original: adaptive ? 1 : rates.native,
          pitch: video.preservesPitch,
          until: 0,
          adaptive,
        };
      }
      owned.target = target;
      owned.previous = [rates.native, rates.video];
      owned.until = performance.now() + 2000;
      recent = [
        ...recent.filter((entry) => performance.now() < entry.until),
        { rate: target, until: owned.until },
      ].slice(-16);
      video.preservesPitch = true;
      if (!matches(rates, target)) set(target);
      poll();
      return owned !== null;
    },
    restore,
    dispose(): void {
      if (disposed) return;
      if (retry !== null) clearTimeout(retry);
      retry = null;
      try {
        restore(true);
      } finally {
        disposed = true;
        forget();
      }
    },
  };
}
