import { useCallback, useEffect, useRef, useState } from 'react';
import { getFollowedChannels } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';

interface FollowedChannelsState {
  channels: FollowedChannel[];
  hasError: boolean;
  isLoading: boolean;
  loadChannels: () => void;
}

export function useFollowedChannels(): FollowedChannelsState {
  const [channels, setChannels] = useState<FollowedChannel[]>([]);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const requestController = useRef<AbortController | null>(null);
  const hasLoaded = useRef(false);

  const loadChannels = useCallback((): void => {
    if ((requestController.current && !requestController.current.signal.aborted) || hasLoaded.current) return;

    const controller = new AbortController();
    requestController.current = controller;
    const { signal } = controller;
    setHasError(false);
    setIsLoading(true);

    getFollowedChannels(signal)
      .then((followedChannels) => {
        if (signal.aborted) return;
        hasLoaded.current = true;
        setChannels(followedChannels);
      })
      .catch(() => {
        if (signal.aborted) return;
        setHasError(true);
      })
      .finally(() => {
        if (requestController.current === controller) requestController.current = null;
        if (!signal.aborted) setIsLoading(false);
      });
  }, []);

  useEffect(
    () => (): void => {
      requestController.current?.abort();
      requestController.current = null;
    },
    [],
  );

  return { channels, hasError, isLoading, loadChannels };
}
