import { getBackgroundReplayChatHistory } from '~/lib/Kick/getChat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

export interface VodSearchProgress {
  loading: boolean;
  progress: number;
  status: string;
  error: string | null;
  range: { from: number; to: number } | null;
}

interface VodChatSearchOptions {
  onMessages: (messages: ChatMessage[]) => void;
  onProgress: (progress: Partial<VodSearchProgress>) => void;
  isFull: () => boolean;
}

/** Sequential, resumable VOD indexing never changes the playback chat's window. */
export function createVodChatSearch({ onMessages, onProgress, isFull }: VodChatSearchOptions) {
  let controller: AbortController | null = null;
  let resume: { key: string; cursor: string; progress: number } | null = null;
  const completed: { channelId: number; from: number; to: number }[] = [];

  const cancel = (): void => {
    if (!controller) return;
    controller.abort();
    controller = null;
    onProgress({ loading: false, status: 'VOD loading paused.' });
  };

  return {
    cancel,
    async load(channelId: number, source: ReplaySource, from: number, to: number): Promise<void> {
      cancel();
      const request = new AbortController();
      controller = request;
      const beginning = source.startedAt + (source.offsetSeconds + from) * 1_000;
      const ending = source.startedAt + (source.offsetSeconds + to) * 1_000;
      const key = `${channelId}:${beginning}:${ending}`;
      if (completed.some((range) => range.channelId === channelId && range.from <= beginning && range.to >= ending)) {
        controller = null;
        onProgress({
          loading: false,
          progress: 1,
          status: 'VOD chat loaded.',
          error: null,
          range: { from: beginning, to: ending },
        });
        return;
      }
      let cursor = resume?.key === key ? resume.cursor : String(ending * 1_000);
      let progress = resume?.key === key ? resume.progress : 0;
      onProgress({ loading: true, progress, status: 'Loading VOD chat.', error: null, range: null });

      try {
        const visited = new Set<string>();
        while (!request.signal.aborted) {
          if (isFull()) break;
          if (visited.has(cursor)) throw new Error('Kick repeated a chat page.');
          visited.add(cursor);
          const page = await getBackgroundReplayChatHistory(channelId, cursor, request.signal);
          request.signal.throwIfAborted();
          onMessages(
            page.messages.filter((message) => {
              const time = Date.parse(message.createdAt);
              return time >= beginning && time <= ending;
            }),
          );
          const oldest = Math.min(...page.messages.map((message) => Date.parse(message.createdAt)));
          progress = Math.max(progress, Math.min(1, (ending - oldest) / Math.max(1, ending - beginning)));
          const complete = !page.cursor || oldest <= beginning;
          resume = !complete && page.cursor ? { key, cursor: page.cursor, progress } : null;
          if (complete && !isFull()) {
            completed.push({ channelId, from: beginning, to: ending });
            onProgress({ range: { from: beginning, to: ending } });
          }
          onProgress({ progress: complete ? 1 : progress });
          if (complete || isFull()) break;
          cursor = page.cursor!;
        }
        if (!request.signal.aborted)
          onProgress({
            loading: false,
            status: isFull() ? 'Index limit reached. Search the messages already loaded.' : 'VOD chat loaded.',
          });
      } catch (error) {
        if (!request.signal.aborted)
          onProgress({
            loading: false,
            error: error instanceof Error ? error.message : 'Could not load VOD chat.',
            status: 'Could not load VOD chat. Retry to continue where it stopped.',
          });
      } finally {
        if (controller === request) controller = null;
      }
    },
  };
}
