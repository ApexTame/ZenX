import { useCallback, useEffect, useRef, useState } from 'react';
import { useChatFeature } from '~/composables/useChatFeature';
import { findReactComponent, findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import {
  CustomCommands,
  filterCustomCommands,
  findCustomCommand,
  getCustomCommandCompletion,
} from '~/modules/custom-commands/commandRegistry';
import { setEditorText } from '~/common/chat/chatEditor';
import { appendChatEvent } from '~/common/chat/chatFeed';
import { useChatContext } from '~/app/chat/ChatContext';
import { getChatHostFiber, getChatHostInput, getChatSuggestionPanel } from '~/common/chat/chatHost';
import { useNuke } from '~/modules/custom-commands/commands/nuke/useNuke';
import type { CustomCommand } from '~/modules/custom-commands/types';
import {
  getNativeCommandRows,
  isNativeCommandHighlighted,
  setNativeCommandIndex,
  openNativeCommandPanel,
} from '~/modules/custom-commands/nativeCommandMenu';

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
      const hidden = row.hidden;
      row.hidden = true;
      return (): void => {
        row.hidden = hidden;
      };
    },
    list.ownerDocument,
  );
}

export function useCustomCommandMenu() {
  const { timeline, moderation, host, state } = useChatContext();
  const actionCommand = useChatFeature('actionCommand');
  const nuke = useNuke(actionCommand);
  const nukeRef = useRef(nuke);
  useEffect(() => {
    nukeRef.current = nuke;
  }, [nuke]);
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
    const unsubscribe = getChatHostInput(host)?.__lexicalEditor?.registerUpdateListener?.(updateValue);

    return (): void => {
      input.removeEventListener('input', updateValue);
      unsubscribe?.();
    };
  }, [host, input]);

  const commandMenuOpen = value.trimStart().startsWith('/');
  const commands = filterCustomCommands(commandMenuOpen ? value : '/', moderation.access.canModerate, actionCommand);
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
    let active = true;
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
            setNativeCommandIndex(list, firstNativeRow ? 0 : null);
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

          const activeNativeRow = nativeRows.find(isNativeCommandHighlighted) ?? firstNativeRow;
          if (!activeNativeRow || activeNativeRow === firstNativeRow) {
            stopKeyboardEvent(event);
            const nextIndex = state.commands.length - 1;
            customCommandIndexRef.current = nextIndex;
            setCustomCommandIndex(nextIndex);
            setNativeCommandIndex(list, null);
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
            setNativeCommandIndex(list, firstNativeRow ? 0 : null);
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
            setNativeCommandIndex(list, firstNativeRow ? 0 : null);
            return;
          }
        }
      }

      if (event.key !== 'Enter') return;

      const match = findCustomCommand(input.textContent ?? '', actionCommand);
      if (!match || (match.command.moderatorOnly && !moderationRef.current.access.canModerate)) return;

      stopKeyboardEvent(event);
      const result = match.command.execute(match.argumentsText, {
        items: timeline.getItems(),
        moderation: moderationRef.current,
      });
      if (typeof result === 'string') {
        setCommandError(result);
        openNativeCommandPanel(list);
        return;
      }
      if (result && 'help' in result) {
        setCommandHelp(result.help);
        openNativeCommandPanel(list);
        return;
      }
      if (result && 'nuke' in result) {
        const error = nukeRef.current.run(result.nuke);
        if (error) {
          setCommandError(error);
          openNativeCommandPanel(list);
          return;
        }
      }
      if (result && 'cancelNuke' in result) nukeRef.current.cancel();
      if (result && 'undoNuke' in result) {
        const error = nukeRef.current.undo();
        if (error) {
          setCommandError(error);
          openNativeCommandPanel(list);
          return;
        }
      }
      if (result && 'copyRegex' in result) {
        const original = input.textContent;
        const copyFailed = (): void => {
          if (!active || !input.isConnected || input.textContent !== original) return;
          setCommandError(`Could not copy automatically. Copy this regex: ${result.copyRegex}`);
          openNativeCommandPanel(list);
        };
        if (!navigator.clipboard) {
          copyFailed();
          return;
        }
        void navigator.clipboard.writeText(result.copyRegex).then(() => {
          if (!active || !input.isConnected) return;
          timeline.update((items) =>
            appendChatEvent(items, {
              kind: 'system',
              id: `regex-${crypto.randomUUID()}`,
              text: `Regex copied: ${result.copyRegex}`,
            }),
          );
          if (input.textContent === original) setEditorText('', getChatHostInput(host));
        }, copyFailed);
        return;
      }
      setEditorText('', getChatHostInput(host));
    };
    window.addEventListener('keydown', execute, true);
    return (): void => {
      active = false;
      window.removeEventListener('keydown', execute, true);
    };
  }, [actionCommand, completeCommand, host, input, timeline, state.channelSlug]);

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
    nuke,
    nukeEnabled: actionCommand,
  };
}
