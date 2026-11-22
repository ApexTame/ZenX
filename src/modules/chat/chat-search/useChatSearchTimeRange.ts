import { useEffect, useState } from 'react';
import {
  formatLocalSearchTime,
  formatSearchTime,
  getSearchRangeError,
  parseSearchTime,
} from '~/modules/chat/chat-search/chatSearchTime';
import type { SearchTimeMode } from '~/modules/chat/chat-search/chatSearchTime';

export function useChatSearchTimeRange(video: HTMLVideoElement | null, offset: number) {
  const [duration, setDuration] = useState(video?.duration ?? 0);
  const [draft, setDraft] = useState({ mode: 'vod' as SearchTimeMode, from: '', to: '' });
  const [applied, setApplied] = useState<{ from: number; to: number } | null>(null);
  const available = Number.isFinite(duration) && duration > 0 && offset > 0;
  const from = parseSearchTime(draft.from, draft.mode, offset) ?? 0;
  const to = parseSearchTime(draft.to, draft.mode, offset, from) ?? duration;
  const error = available ? getSearchRangeError(from, to, duration, draft.mode) : null;
  const valid = available && error === null;
  const format = (seconds: number, mode = draft.mode): string =>
    mode === 'local' ? formatLocalSearchTime(offset + seconds * 1_000) : formatSearchTime(seconds);

  useEffect(() => {
    if (!video) return;
    const update = (): void => setDuration(video.duration);
    video.addEventListener('durationchange', update);
    update();
    return (): void => video.removeEventListener('durationchange', update);
  }, [video]);

  return {
    from: applied?.from ?? 0,
    to: applied?.to ?? duration,
    valid: available && (applied === null || applied.to <= duration),
    mode: draft.mode,
    wholeVod: applied === null || (applied.from === 0 && applied.to === duration),
    input: {
      ...draft,
      available,
      error,
      canApply: valid,
      startLabel: available ? format(0) : '0:00:00',
      endLabel: available ? format(duration) : 'hh:mm:ss',
      setFrom: (from: string): void => setDraft((current) => ({ ...current, from })),
      setTo: (to: string): void => setDraft((current) => ({ ...current, to })),
      setMode: (mode: SearchTimeMode): void => {
        if (!available) return;
        setDraft({
          mode,
          from: format(valid ? from : (applied?.from ?? 0), mode),
          to: format(valid ? to : (applied?.to ?? duration), mode),
        });
      },
      useCurrent: (field: 'from' | 'to'): void => {
        if (video && available) setDraft((current) => ({ ...current, [field]: format(video.currentTime) }));
      },
      apply: (): void => {
        if (valid) setApplied({ from, to });
      },
      reset: (): void => {
        setDraft((current) => ({ ...current, from: '', to: '' }));
        setApplied(null);
      },
    },
  };
}

export type ChatSearchTimeRange = ReturnType<typeof useChatSearchTimeRange>['input'];
