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
import { setEditorText } from '~/common/editor';
import { useChatFeature } from '~/composables/useChatFeature';

interface CustomCommandMenuProps {
  items: ChatFeedItem[];
  moderation: ModerationController;
}

const nativeActiveClass = 'bg-[#2A2D32AA]';

function completeCommand(commandName: string): void {
  setEditorText(`/${commandName} `);
}

function getNativeCommandRows(list: HTMLUListElement, root: HTMLElement | null): HTMLElement[] {
  return Array.from(list.children).filter(
    (element): element is HTMLElement => element instanceof HTMLElement && element !== root,
  );
}

function setNativeCommandHighlight(list: HTMLUListElement, root: HTMLElement | null, row: HTMLElement | null): void {
  getNativeCommandRows(list, root).forEach((candidate) => {
    candidate.classList.toggle(nativeActiveClass, candidate === row);
  });
}

function stopKeyboardEvent(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function findCommandList(): HTMLUListElement | null {
  return document.querySelector<HTMLUListElement>('#chat-command-suggestion-panel ul');
}

function getCommandQuery(value: string): string {
  return value.trimStart().match(/^\/(\S*)/u)?.[1] ?? '';
}

function renderCommandUsage(usage: string, commandName: string, query: string): React.JSX.Element {
  const matchedLength = commandName.toLocaleLowerCase().startsWith(query.toLocaleLowerCase()) ? query.length : 0;
  if (!matchedLength) return <>{usage}</>;

  return (
    <>
      <span className="zenx-command-match">{usage.slice(0, matchedLength)}</span>
      <span>{usage.slice(matchedLength)}</span>
    </>
  );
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
  const [customCommandIndex, setCustomCommandIndex] = useState<number | null>(null);
  const itemsRef = useRef(items);
  const moderationRef = useRef(moderation);
  const mountPointRef = useRef<HTMLElement | null>(null);
  const customCommandIndexRef = useRef<number | null>(null);
  const commandStateRef = useRef({ open: false, commands: CustomCommands });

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

    let lastValue = input.textContent ?? '';
    const updateValue = (): void => {
      const nextValue = input.textContent ?? '';
      if (nextValue === lastValue) return;
      lastValue = nextValue;
      customCommandIndexRef.current = null;
      setCustomCommandIndex(null);
      setValue(nextValue);
    };
    input.addEventListener('input', updateValue);
    updateValue();
    const observer = new MutationObserver(updateValue);
    observer.observe(input, { characterData: true, childList: true, subtree: true });

    return (): void => {
      input.removeEventListener('input', updateValue);
      observer.disconnect();
    };
  }, [input]);

  const commandMenuOpen = enabled && value.trimStart().startsWith('/');
  const commands = commandMenuOpen ? filterCustomCommands(value, moderation.access.canModerate) : CustomCommands;

  useEffect(() => {
    commandStateRef.current = { open: commandMenuOpen, commands };
  }, [commandMenuOpen, commands]);

  useEffect(() => {
    if (!input || !commandMenuOpen || !commands.length) return;

    const mount = (): void => {
      const list = findCommandList();
      if (!list) return;
      hideNativeEmptyMessage(list);
      if (mountPointRef.current?.parentElement === list) return;

      mountPointRef.current?.remove();
      const nextMountPoint = document.createElement('li');
      nextMountPoint.className = 'zenx-command-root';
      list.prepend(nextMountPoint);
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
      if (!(event.target instanceof Node) || !input.contains(event.target)) return;

      const state = commandStateRef.current;
      const list = state.open ? findCommandList() : null;
      const root = mountPointRef.current;
      const nativeRows = list && root ? getNativeCommandRows(list, root) : [];
      const firstNativeRow = nativeRows[0] ?? null;
      const selectedCustomIndex = customCommandIndexRef.current;

      if (state.open && state.commands.length && list && root) {
        if (event.key === 'Tab') {
          const command = getCustomCommandCompletion(state.commands, selectedCustomIndex, input.textContent ?? '');
          if (command) {
            stopKeyboardEvent(event);
            completeCommand(command.name);
            customCommandIndexRef.current = null;
            setCustomCommandIndex(null);
            setNativeCommandHighlight(list, root, firstNativeRow);
            return;
          }
        }

        if (event.key === 'ArrowUp') {
          if (selectedCustomIndex !== null) {
            stopKeyboardEvent(event);
            const nextIndex = Math.max(0, selectedCustomIndex - 1);
            customCommandIndexRef.current = nextIndex;
            setCustomCommandIndex(nextIndex);
            return;
          }

          const activeNativeRow = nativeRows.find((row) => row.classList.contains(nativeActiveClass)) ?? firstNativeRow;
          if (!activeNativeRow || activeNativeRow === firstNativeRow) {
            stopKeyboardEvent(event);
            const nextIndex = state.commands.length - 1;
            customCommandIndexRef.current = nextIndex;
            setCustomCommandIndex(nextIndex);
            setNativeCommandHighlight(list, root, null);
            return;
          }
        }

        if (event.key === 'ArrowDown' && selectedCustomIndex !== null) {
          stopKeyboardEvent(event);
          if (selectedCustomIndex < state.commands.length - 1) {
            const nextIndex = selectedCustomIndex + 1;
            customCommandIndexRef.current = nextIndex;
            setCustomCommandIndex(nextIndex);
          } else {
            customCommandIndexRef.current = null;
            setCustomCommandIndex(null);
            setNativeCommandHighlight(list, root, firstNativeRow);
          }
          return;
        }

        if (event.key === 'Enter' && selectedCustomIndex !== null) {
          const command = state.commands[selectedCustomIndex];
          if (command) {
            stopKeyboardEvent(event);
            completeCommand(command.name);
            customCommandIndexRef.current = null;
            setCustomCommandIndex(null);
            setNativeCommandHighlight(list, root, firstNativeRow);
            return;
          }
        }
      }

      if (event.key !== 'Enter') return;

      const match = findCustomCommand(input.textContent ?? '');
      if (
        !match ||
        !match.argumentsText.trim() ||
        (match.command.moderatorOnly && !moderationRef.current.access.canModerate)
      )
        return;

      stopKeyboardEvent(event);
      match.command.execute(match.argumentsText, {
        items: itemsRef.current,
        moderation: moderationRef.current,
      });
      setEditorText('');
    };
    window.addEventListener('keydown', execute, true);
    return (): void => window.removeEventListener('keydown', execute, true);
  }, [enabled, input]);

  if (!commandMenuOpen || !mountPoint?.isConnected || !commands.length) return null;
  const commandQuery = getCommandQuery(value);

  return createPortal(
    <>
      <div className="zenx-command-heading">ZenX Commands</div>
      <div className="zenx-command-list">
        {commands.map((command, index) => (
          <button
            key={command.name}
            className={`zenx-command${customCommandIndex === index ? ' selected' : ''}`}
            tabIndex={-1}
            onPointerDownCapture={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClickCapture={(event) => {
              event.preventDefault();
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              completeCommand(command.name);
            }}
          >
            <span className="zenx-command-label">{renderCommandUsage(command.usage, command.name, commandQuery)}</span>
            <span className="zenx-command-description">{command.description}</span>
          </button>
        ))}
      </div>
    </>,
    mountPoint,
  );
}
