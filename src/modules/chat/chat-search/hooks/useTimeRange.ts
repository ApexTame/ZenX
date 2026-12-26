import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatLocalSearchTime,
  formatSearchTime,
  getSearchRangeError,
  parseSearchTime,
} from '~/modules/chat/chat-search/core/searchTime';
import type { SearchClock } from '~/modules/chat/chat-search/core/searchTime';
import type { SearchTimeMode } from '~/modules/chat/chat-search/core/searchTypes';

export function useTimeRange(video: HTMLVideoElement | null, clock: SearchClock) {
  const [duration, setDuration] = useState(video?.duration ?? 0);
  // Keep known playback positions numeric. A wall-clock string can denote two different instants.
  const [draft, setDraft] = useState<{ mode: SearchTimeMode; from: string | number; to: string | number }>({
    mode: 'vod',
    from: '',
    to: '',
  });
  const [applied, setApplied] = useState<{ from: number; to: number } | null>(null);

  const available = Number.isFinite(duration) && duration > 0 && clock.origin > 0;
  const canUseCurrent = available && Boolean(video?.isConnected && Number.isFinite(video.currentTime));
  const from = typeof draft.from === 'number' ? draft.from : (parseSearchTime(draft.from, draft.mode, clock) ?? 0);
  const to = typeof draft.to === 'number' ? draft.to : (parseSearchTime(draft.to, draft.mode, clock, from) ?? duration);
  const error = available ? getSearchRangeError(from, to, duration, draft.mode) : null;
  const valid = available && error === null;

  const format = useCallback(
    (seconds: number, mode = draft.mode): string =>
      mode === 'local' ? formatLocalSearchTime(clock.timestamp(seconds)) : formatSearchTime(seconds),
    [clock, draft.mode],
  );

  useEffect(() => {
    if (!video) return;
    const sync = (): void => {
      if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
    };
    video.addEventListener('durationchange', sync);
    sync();
    return (): void => video.removeEventListener('durationchange', sync);
  }, [video]);

  const setFrom = useCallback((value: string): void => {
    setDraft((current) => ({ ...current, from: value }));
  }, []);

  const setTo = useCallback((value: string): void => {
    setDraft((current) => ({ ...current, to: value }));
  }, []);

  const setMode = useCallback(
    (mode: SearchTimeMode): void => {
      if (!available) return;
      setDraft({
        mode,
        from: valid ? from : (applied?.from ?? 0),
        to: valid ? to : (applied?.to ?? duration),
      });
    },
    [applied, available, duration, from, to, valid],
  );

  const useCurrent = useCallback(
    (field: 'from' | 'to'): void => {
      if (!available || !video?.isConnected || !Number.isFinite(video.currentTime)) return;
      const seconds = Math.floor(video.currentTime);
      setDraft((current) => ({ ...current, [field]: seconds }));
    },
    [available, video],
  );

  const apply = useCallback((): void => {
    if (valid) setApplied({ from, to });
  }, [from, to, valid]);

  const reset = useCallback((): void => {
    setDraft((current) => ({ ...current, from: '', to: '' }));
    setApplied(null);
  }, []);

  const wholeVod = applied === null || (applied.from === 0 && applied.to === duration);
  const summary = !wholeVod && applied && available ? `${format(applied.from)} – ${format(applied.to)}` : null;

  const input = useMemo(
    () => ({
      ...draft,
      from: typeof draft.from === 'number' ? format(draft.from) : draft.from,
      to: typeof draft.to === 'number' ? format(draft.to) : draft.to,
      available,
      canUseCurrent,
      wholeVod,
      summary,
      error,
      canApply: valid,
      startLabel: available ? format(0) : '0:00:00',
      endLabel: available ? format(duration) : 'hh:mm:ss',
      setFrom,
      setTo,
      setMode,
      useCurrent,
      apply,
      reset,
    }),
    [
      apply,
      available,
      canUseCurrent,
      draft,
      duration,
      error,
      format,
      reset,
      setFrom,
      setMode,
      setTo,
      summary,
      useCurrent,
      valid,
      wholeVod,
    ],
  );

  return {
    from: applied?.from ?? 0,
    to: applied?.to ?? duration,
    valid: available && (applied === null || applied.to <= duration),
    mode: draft.mode,
    wholeVod,
    input,
  };
}

export type TimeRangeInput = ReturnType<typeof useTimeRange>['input'];
