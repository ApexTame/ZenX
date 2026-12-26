import { useEffect, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { getChannelUser } from '~/lib/Kick/getUser';
import type { KickChatSender } from '~/types/chat';

interface SenderRequest {
  controller: AbortController;
  promise: Promise<KickChatSender>;
  subscribers: number;
}

const requests = new Map<string, SenderRequest>();

export function useChatSender(username: string, suppliedSender?: KickChatSender): KickChatSender | null {
  const { state, timeline } = useChatContext();
  const participant = useSyncExternalStore(
    (listener) => timeline.subscribeParticipant(username, listener),
    () => timeline.getParticipantName(username),
    () => timeline.getParticipantName(username),
  );
  const knownSender = suppliedSender ?? (participant ? timeline.getParticipant(username) : undefined);
  const key = `${state.channelSlug}/${username.toLocaleLowerCase()}`;
  const [resolved, setResolved] = useState<{ key: string; sender: KickChatSender } | null>(null);

  useEffect(() => {
    if (knownSender) return;
    let request = requests.get(key);
    if (!request) {
      const controller = new AbortController();
      request = {
        controller,
        promise: getChannelUser(state.channelSlug, username, controller.signal),
        subscribers: 0,
      };
      requests.set(key, request);
    }
    const current = request;
    current.subscribers += 1;
    let active = true;
    current.promise.then(
      (sender) => {
        if (active) setResolved({ key, sender });
      },
      () => {
        if (requests.get(key) === current) requests.delete(key);
      },
    );
    return (): void => {
      active = false;
      current.subscribers -= 1;
      if (current.subscribers === 0) {
        current.controller.abort();
        if (requests.get(key) === current) requests.delete(key);
      }
    };
  }, [key, knownSender, state.channelSlug, username]);

  return knownSender ?? (resolved?.key === key ? resolved.sender : null);
}
