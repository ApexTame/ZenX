import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ModerationController } from '~/composables/useModeration';
import type { ChatFeedItem } from '~/types/events';
import {
  CustomCommands,
  filterCustomCommands,
  findCustomCommand,
  getCustomCommandCompletion,
} from '~/modules/custom-commands/commandRegistry';
import { completeCommandInput, replaceCommandInput } from '~/modules/custom-commands/commandEditor';
import { useChatFeature } from '~/composables/useChatFeature';

interface CustomCommandMenuProps {
  items: ChatFeedItem[];
  moderation: ModerationController;
}

const handledCompletionEvents = new WeakSet<KeyboardEvent>();

function findCommandSurface(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#chat-command-suggestion-panel > .bg-surface-base');
}

function hideNativeEmptyMessage(surface: HTMLElement): void {
  const emptyMessage = Array.from(surface.querySelectorAll<HTMLElement>('*')).find(
    (element) => !element.children.length && element.textContent?.trim() === 'No command matches',
  );
  emptyMessage?.classList.add('zenx-command-empty');
}

function restoreNativeEmptyMessage(): void {
  document
    .querySelectorAll<HTMLElement>('.zenx-command-empty')
    .forEach((element) => element.classList.remove('zenx-command-empty'));
}

export function CustomCommandMenu({ items, moderation }: CustomCommandMenuProps): React.JSX.Element | null {
  const enabled = useChatFeature('actionCommand');
  const [input, setInput] = useState<HTMLElement | null>(null);
  const [mountPoint, setMountPoint] = useState<HTMLElement | null>(null);
  const [value, setValue] = useState('');
  const itemsRef = useRef(items);
  const moderationRef = useRef(moderation);
  const mountPointRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    itemsRef.current = items;
    moderationRef.current = moderation;
  }, [items, moderation]);

  useEffect(() => {
    if (!enabled) return;
    const findInput = (): void => {
      setInput(document.querySelector<HTMLElement>('#chat-input-wrapper [contenteditable]'));
    };
    findInput();
    const observer = new MutationObserver(findInput);
    observer.observe(document.body, { childList: true, subtree: true });
    return (): void => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!input) return;

    const updateValue = (): void => setValue(input.textContent ?? '');
    input.addEventListener('input', updateValue);
    updateValue();

    return (): void => input.removeEventListener('input', updateValue);
  }, [input]);

  const commandMenuOpen = enabled && value.trimStart().startsWith('/');
  const commands = commandMenuOpen ? filterCustomCommands(value, moderation.access.canModerate) : CustomCommands;
  useEffect(() => {
    if (!input || !commandMenuOpen || !commands.length) return;

    const mount = (): void => {
      const surface = findCommandSurface();
      if (!surface) return;
      hideNativeEmptyMessage(surface);
      if (mountPointRef.current?.parentElement === surface) return;

      mountPointRef.current?.remove();
      const nextMountPoint = document.createElement('div');
      nextMountPoint.className = 'zenx-command-root';
      surface.prepend(nextMountPoint);
      mountPointRef.current = nextMountPoint;
      setMountPoint(nextMountPoint);
    };
    const observer = new MutationObserver(mount);
    observer.observe(document.body, { childList: true, subtree: true });
    queueMicrotask(mount);

    return (): void => {
      observer.disconnect();
      mountPointRef.current?.remove();
      mountPointRef.current = null;
      restoreNativeEmptyMessage();
    };
  }, [commandMenuOpen, commands.length, input]);

  useEffect(() => {
    if (!enabled || !input) return;
    const execute = (event: KeyboardEvent): void => {
      if (!input.contains(event.target as Node)) return;
      if (event.key === 'Tab') {
        if (handledCompletionEvents.has(event)) return;
        const completion = getCustomCommandCompletion(
          input.textContent ?? '',
          moderationRef.current.access.canModerate,
        );
        if (!completion) return;

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        handledCompletionEvents.add(event);
        completeCommandInput(completion.name);
        return;
      }
      if (event.key !== 'Enter') return;

      const match = findCustomCommand(input.textContent ?? '');
      if (!match || (match.command.moderatorOnly && !moderationRef.current.access.canModerate)) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      match.command.execute(match.argumentsText, {
        items: itemsRef.current,
        moderation: moderationRef.current,
      });
      replaceCommandInput('');
    };
    window.addEventListener('keydown', execute, true);
    return (): void => window.removeEventListener('keydown', execute, true);
  }, [enabled, input]);

  if (!commandMenuOpen || !mountPoint?.isConnected || !commands.length) return null;

  return createPortal(
    <div className="zenx-commands">
      <h2>ZenX Commands</h2>
      {commands.map((command) => (
        <button
          key={command.name}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => completeCommandInput(command.name)}
        >
          <span>{command.usage}</span>
          <small>{command.description}</small>
        </button>
      ))}
    </div>,
    mountPoint,
  );
}
