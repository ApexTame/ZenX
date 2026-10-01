import { useCallback, useEffect, useRef, useState } from 'react';
import { findReactComponent, findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import {
  CustomCommands,
  filterCustomCommands,
  findCustomCommand,
  getCustomCommandCompletion,
} from '~/modules/custom-commands/commandRegistry';
import { setEditorText } from '~/common/chat/chatEditor';
import { useChatContext } from '~/app/chat/ChatContext';
import { getChatHostFiber, getChatHostInput, getChatSuggestionPanel } from '~/common/chat/chatHost';
import { retainChatItems } from '~/common/chat/chatFeed';
import type { CustomCommand } from '~/modules/custom-commands/types';

const nativeActiveClass = 'bg-[#2A2D32AA]';

function getNativeCommandRows(list: HTMLElement, root: HTMLElement | null): HTMLElement[] {
  return Array.from(list.children).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && element !== root && !element.classList.contains('zenx-command-empty'),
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

function findCommandList(host: HTMLElement): HTMLUListElement | null {
  const root = getChatHostFiber(host);
  if (!root) return null;
  const list = findReactComponent<Record<string, unknown>>(
    (fiber) => fiber.type === 'ul' && Boolean(getChatSuggestionPanel(fiber, host, 'command')),
    root,
  );
  return list?.stateNode instanceof HTMLUListElement ? list.stateNode : null;
}
function suppressNativeEmptyMessage(list: HTMLElement): () => void {
  return watchReactHost(
    (_props, fiber) =>
      fiber.type === 'li' &&
      fiber.stateNode instanceof HTMLElement &&
      list.contains(fiber.stateNode) &&
      Boolean(findFiberParent<{ empty?: boolean }>(fiber, (parent) => parent.memoizedProps?.empty === true)),
    (row) => {
      row.classList.add('zenx-command-empty');
      return (): void => row.classList.remove('zenx-command-empty');
    },
    list.ownerDocument,
  );
}

export function useCustomCommandMenu() {
  const { timeline, state: chatState, settings, moderation, host } = useChatContext();
  const completeCommand = useCallback(
    (commandName: string): void => setEditorText(`/${commandName} `, getChatHostInput(host)),
    [host],
  );
  const [input, setInput] = useState<HTMLElement | null>(null);
  const [mountPoint, setMountPoint] = useState<HTMLElement | null>(null);
  const [nativeAnchor, setNativeAnchor] = useState<Node | null>(null);
  const [value, setValue] = useState('');
  const [commandError, setCommandError] = useState<string | null>(null);
  const [commandHelp, setCommandHelp] = useState<CustomCommand | null>(null);
  const [customCommandIndex, setCustomCommandIndex] = useState<number | null>(null);
  const moderationRef = useRef(moderation);
  const mountPointRef = useRef<HTMLLIElement | null>(null);
  const customCommandIndexRef = useRef<number | null>(null);
  const commandStateRef = useRef({ open: false, commands: CustomCommands });

  useEffect(() => {
    moderationRef.current = moderation;
  }, [moderation]);

  useEffect(
    () =>
      watchReactHost(
        (props, fiber) => props['data-testid'] === 'chat-input' && fiber.stateNode === getChatHostInput(host),
        (element) => {
          setInput(element);
          return (): void => setInput(null);
        },
        host.ownerDocument,
      ),
    [host],
  );

  useEffect(() => {
    if (!input) return;

    let lastValue: string | null = null;
    const updateValue = (): void => {
      const nextValue = input.textContent ?? '';
      if (nextValue === lastValue) return;
      lastValue = nextValue;
      setCommandError(null);
      setCommandHelp(null);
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

  const commandMenuOpen = value.trimStart().startsWith('/');
  const commands = commandMenuOpen ? filterCustomCommands(value, moderation.access.canModerate) : CustomCommands;
  const hasCommands = commands.length > 0;

  useEffect(() => {
    commandStateRef.current = { open: commandMenuOpen, commands };
  }, [commandMenuOpen, commands]);

  useEffect(() => {
    if (!input || !commandMenuOpen || !hasCommands) return;
    return watchReactHost(
      (_props, fiber) => fiber.type === 'ul' && Boolean(getChatSuggestionPanel(fiber, host, 'command')),
      (list) => {
        const restoreNativeEmptyMessage = suppressNativeEmptyMessage(list);
        setNativeAnchor(getNativeCommandRows(list, mountPointRef.current)[0] ?? null);
        setMountPoint(list);
        return (): void => {
          setMountPoint(null);
          restoreNativeEmptyMessage();
        };
      },
      host.ownerDocument,
    );
  }, [commandMenuOpen, hasCommands, host, input]);

  useEffect(() => {
    if (!input) return;
    const execute = (event: KeyboardEvent): void => {
      if (!(event.target instanceof Node) || !input.contains(event.target)) return;

      const state = commandStateRef.current;
      const list = state.open ? findCommandList(host) : null;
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
        (!match.argumentsText.trim() && match.command.name !== 'help') ||
        (match.command.moderatorOnly && !moderationRef.current.access.canModerate)
      )
        return;

      stopKeyboardEvent(event);
      const result = match.command.execute(match.argumentsText, {
        items: chatState.replaySource
          ? timeline.getItems()
          : retainChatItems(timeline.getItems(), settings.performance.historyLimit),
        moderation: moderationRef.current,
      });
      if (typeof result === 'string') {
        setCommandError(result);
        return;
      }
      if (result?.help) {
        setCommandHelp(result.help);
        return;
      }
      setEditorText('', getChatHostInput(host));
    };
    window.addEventListener('keydown', execute, true);
    return (): void => window.removeEventListener('keydown', execute, true);
  }, [completeCommand, host, input, timeline, chatState.replaySource, settings.performance.historyLimit]);

  return {
    commandMenuOpen,
    mountPoint,
    nativeAnchor,
    mountPointRef,
    commands,
    customCommandIndex,
    value,
    commandError,
    commandHelp,
    completeCommand,
  };
}
