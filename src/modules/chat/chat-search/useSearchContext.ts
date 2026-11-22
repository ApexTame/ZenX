import { useEffect, useState } from 'react';
import type { SearchMessage } from '~/modules/chat/chat-search/useChatSearchPanel';

export function useSearchContext(context: SearchMessage[] | null) {
  const [messages, setMessages] = useState(context);
  const closing = context === null && messages !== null;

  // Keep the surrounding messages mounted while their row collapses.
  if (context !== null && context !== messages) setMessages(context);

  useEffect(() => {
    if (!closing) return;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
    const timer = window.setTimeout(() => setMessages(null), delay);
    return (): void => window.clearTimeout(timer);
  }, [closing]);

  return { messages, closing };
}
