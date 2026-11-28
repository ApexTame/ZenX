import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatLocalSearchTime,
  formatSearchTime,
  getSearchRangeError,
  parseSearchTime,
} from '~/modules/chat/chat-search/core/searchTime';
import type { SearchTimeMode } from '~/modules/chat/chat-search/core/searchTypes';

export function useTimeRange(video: HTMLVideoElement | null, offset: number) {
  const [duration, setDuration] = useState(video?.duration ?? 0);
  const [draft, setDraft] = useState<{ mode: SearchTimeMode; from: string; to: string }>({
    mode: 'vod',
    from: '',
    to: '',
  });
  const [applied, setApplied] = useState<{ from: number; to: number } | null>(null);

  const available = Number.isFinite(duration) && duration > 0 && offset > 0;
  const from = parseSearchTime(draft.from, draft.mode, offset) ?? 0;
  const to = parseSearchTime(draft.to, draft.mode, offset, from) ?? duration;
  const error = available ? getSearchRangeError(from, to, duration, draft.mode) : null;
  const valid = available && error === null;

  const format = useCallback(
    (seconds: number, mode = draft.mode): string =>
      mode === 'local' ? formatLocalSearchTime(offset + seconds * 1_000) : formatSearchTime(seconds),
    [draft.mode, offset],
  );

  useEffect(() => {
    if (!video) return;
    const sync = (): void => setDuration(video.duration);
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
        from: format(valid ? from : (applied?.from ?? 0), mode),
        to: format(valid ? to : (applied?.to ?? duration), mode),
      });
    },
    [applied, available, duration, format, from, to, valid],
  );

  const useCurrent = useCallback(
    (field: 'from' | 'to'): void => {
      if (video && available) setDraft((current) => ({ ...current, [field]: format(video.currentTime) }));
    },
    [available, format, video],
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
      available,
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
