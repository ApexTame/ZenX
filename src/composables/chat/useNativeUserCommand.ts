import { useEffect } from 'react';
import { getChatHostInput } from '~/common/chat/chatHost';
import { setEditorText } from '~/common/chat/chatEditor';

export function parseNativeUserCommand(value: string): string | null {
  const text = value.replace(/[\u200B-\u200D\u2060\uFEFF]/gu, '').trim();
  return text.match(/^\/user\s+@?([^\s]+)\s*$/iu)?.[1] ?? null;
}

export function useNativeUserCommand(enabled: boolean, host: HTMLElement, onOpen: (username: string) => void): void {
  useEffect(() => {
    if (!enabled) return;

    const intercept = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !(event.target instanceof Node)) return;
      const input = getChatHostInput(host);
      if (!input?.contains(event.target)) return;
      const username = parseNativeUserCommand(input.textContent ?? '');
      if (!username) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setEditorText('', input);
      onOpen(username);
    };

    window.addEventListener('keydown', intercept, true);
    return (): void => window.removeEventListener('keydown', intercept, true);
  }, [enabled, host, onOpen]);
}
