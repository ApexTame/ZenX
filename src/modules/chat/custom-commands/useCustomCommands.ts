import { useEffect, useMemo, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { watchReactHost } from '~/composables/UseReactHook';
import { getChatHostInput } from '~/common/chat/chatHost';
import { setEditorText } from '~/common/chat/chatEditor';
import { appendChatEvent } from '~/common/chat/chatFeed';
import { commandSuggestions, findCommand, readCommand } from './commandRegistry';
import type { ChatCommand } from './types';
import { nativeCommandMenu, watchCommandList } from './nativeCommandMenu';
import { useNuke } from './commands/nuke/useNuke';
import { readNukeInput } from './commands/nuke/parse';
import { getNukeDefaults, NUKE_ENABLED } from './commands/nuke/settings';
import { generateRegex } from './commands/regex/regexCommand';

interface MenuSelection {
  choices: ChatCommand[];
  selected: number | null;
}

function claimKey(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function isCommandNameOnly(text: string): boolean {
  return /^\/\S*\s*$/u.test(text);
}

export function useCustomCommands() {
  const context = useChatContext();
  const { host, moderation, timeline } = context;
  const enabled = useToggleSetting(NUKE_ENABLED);
  const nuke = useNuke(enabled);
  const [input, setInput] = useState<HTMLElement | null>(null);
  const [list, setList] = useState<HTMLElement | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState<ChatCommand | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const menuSelection = useRef<MenuSelection>({ choices: [], selected: null });
  const latestContext = useRef({ context, enabled });

  useEffect(() => {
    latestContext.current = { context, enabled };
  }, [context, enabled]);

  const typedCommand = readCommand(value);
  const knownCommand = findCommand(typedCommand?.name ?? '');
  const choices = useMemo(() => {
    if (error && knownCommand) return [knownCommand];
    if (!value.startsWith('/')) return [];
    return commandSuggestions(value, moderation.access.canModerate, enabled);
  }, [enabled, error, knownCommand, moderation.access.canModerate, value]);

  useEffect(() => {
    menuSelection.current = { choices, selected };
  }, [choices, selected]);

  useEffect(() => {
    return watchReactHost(
      (props, fiber) => props['data-testid'] === 'chat-input' && fiber.stateNode === getChatHostInput(host),
      (element) => {
        setInput(element);
        return () => setInput(null);
      },
      host.ownerDocument,
    );
  }, [host]);

  useEffect(() => {
    if (!input) return;

    let previousText = '';
    function onInputChange(): void {
      const text = input?.textContent ?? '';
      if (text === previousText) return;
      previousText = text;
      setValue(text);
      setError(null);
      setHelp(null);
      setSelected(null);
      setDismissed(false);
      menuSelection.current.selected = null;
    }

    input.addEventListener('input', onInputChange);
    onInputChange();
    const editor = getChatHostInput(host)?.__lexicalEditor;
    const unsubscribeEditor = editor?.registerUpdateListener?.(onInputChange);
    return () => {
      input.removeEventListener('input', onInputChange);
      unsubscribeEditor?.();
    };
  }, [host, input]);

  const open = Boolean(input && value.startsWith('/') && choices.length && !dismissed);
  useEffect(() => {
    if (!open) return;
    return watchCommandList(host, (element) => {
      setList(element);
      return () => setList(null);
    });
  }, [host, open]);

  useEffect(() => {
    if (!open || !list) return;
    const menu = nativeCommandMenu(list);
    menu.show();
    // Kick scrolls its first highlighted command past the ZenX rows above it.
    menu.select(-1);
    list.scrollTo(0, 0);
    list.parentElement?.scrollTo(0, 0);
  }, [list, open, value, error, help]);

  useEffect(() => {
    if (!input) return;
    const chatInput = input;
    let mounted = true;

    function showError(message: string): void {
      setError(message);
      setDismissed(false);
      if (list) nativeCommandMenu(list).show();
    }

    function showHelp(command: ChatCommand, argumentsText: string): void {
      let target: ChatCommand | undefined = command;
      if (command.name === 'help' && argumentsText.trim()) {
        target = findCommand(argumentsText.trim().replace(/^\//u, ''));
      }

      const canModerate = latestContext.current.context.moderation.access.canModerate;
      if (!target || (target.moderatorOnly && !canModerate)) {
        throw new Error('Unknown command. Use /help nuke or /help regex.');
      }

      setHelp(target);
      setError(null);
      setDismissed(false);
      if (list) nativeCommandMenu(list).show();
    }

    function copyRegex(argumentsText: string, submittedText: string): void {
      const pattern = generateRegex(argumentsText);
      if (!navigator.clipboard) throw new Error('Clipboard is unavailable. Regex: ' + pattern);

      void navigator.clipboard.writeText(pattern).then(
        () => {
          if (!mounted || !chatInput.isConnected) return;
          const text = 'Regex copied: ' + pattern;
          timeline.update((items) => appendChatEvent(items, { kind: 'system', id: crypto.randomUUID(), text }));
          if (chatInput.textContent === submittedText) setEditorText('', getChatHostInput(host));
        },
        () => {
          if (mounted && chatInput.textContent === submittedText) showError('Could not copy. Regex: ' + pattern);
        },
      );
    }

    function executeCommand(command: ChatCommand, argumentsText: string, submittedText: string): void {
      const current = latestContext.current;
      if (command.moderatorOnly && !current.context.moderation.access.canModerate) {
        throw new Error('Moderator access is required.');
      }
      if ((command.name === 'nuke' || command.name === 'undo') && !current.enabled) {
        throw new Error('Enable the Nuke command in settings first.');
      }

      const needsHelp = command.name === 'help' || (!argumentsText.trim() && command.name !== 'undo');
      if (needsHelp) {
        showHelp(command, argumentsText);
        return;
      }
      if (command.name === 'regex') {
        copyRegex(argumentsText, submittedText);
        return;
      }

      const controller = nuke.current;
      if (!controller) throw new Error('Nuke is available in live channel chat.');
      if (command.name === 'undo') {
        if (argumentsText.trim()) throw new Error('Use /undo with no arguments.');
        controller.undo();
      } else if (argumentsText.trim().toLowerCase() === 'cancel') {
        controller.cancel();
      } else {
        const parsed = readNukeInput(argumentsText, getNukeDefaults());
        if (parsed.error) throw new Error(parsed.error);
        controller.run(parsed.request);
      }
      setEditorText('', getChatHostInput(host));
    }

    function selectCommand(index: number | null): void {
      menuSelection.current.selected = index;
      setSelected(index);
    }

    function completeCommand(command: ChatCommand): void {
      setEditorText('/' + command.name + ' ', getChatHostInput(host));
      selectCommand(null);
    }

    function handleMenuKey(event: KeyboardEvent, text: string): boolean {
      const { choices: suggestions, selected: index } = menuSelection.current;
      const menu = list ? nativeCommandMenu(list) : null;
      const nameOnly = isCommandNameOnly(text);

      if (event.key === 'Escape') {
        setDismissed(true);
        return true;
      }
      if (event.key === 'Tab' && nameOnly && suggestions.length && (index !== null || suggestions.length === 1)) {
        claimKey(event);
        completeCommand(suggestions[index ?? 0]);
        return true;
      }
      if (menu && suggestions.length && event.key === 'ArrowUp') {
        const rows = menu.rows();
        const atFirstNativeRow = rows.length > 0 && menu.selected(rows[0]);
        const nativeHasSelection = rows.some(menu.selected);
        if (index !== null || !nativeHasSelection || atFirstNativeRow) {
          claimKey(event);
          selectCommand(index === null ? suggestions.length - 1 : Math.max(0, index - 1));
          menu.select(-1);
          return true;
        }
      }
      if (menu && event.key === 'ArrowDown' && index !== null) {
        claimKey(event);
        if (index + 1 < suggestions.length) {
          selectCommand(index + 1);
        } else {
          selectCommand(null);
          menu.select(0);
        }
        return true;
      }
      const plainEnter = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
      if (plainEnter && index !== null && nameOnly && suggestions[index]) {
        claimKey(event);
        completeCommand(suggestions[index]);
        return true;
      }
      return false;
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (!(event.target instanceof Node) || !chatInput.contains(event.target) || event.isComposing) return;
      const text = chatInput.textContent ?? '';
      if (handleMenuKey(event, text)) return;
      if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;

      const parsed = readCommand(text);
      const command = findCommand(parsed?.name ?? '');
      if (!parsed || !command) return;

      claimKey(event);
      try {
        executeCommand(command, parsed.argumentsText, text);
      } catch (problem) {
        showError(problem instanceof Error ? problem.message : 'Could not run this command.');
      }
    }

    const ownerWindow = input.ownerDocument.defaultView;
    ownerWindow?.addEventListener('keydown', onKeyDown, true);
    return () => {
      mounted = false;
      ownerWindow?.removeEventListener('keydown', onKeyDown, true);
    };
  }, [host, input, list, nuke, timeline, context.state.channelSlug]);

  function complete(name: string): void {
    if (isCommandNameOnly(input?.textContent ?? '')) {
      setEditorText('/' + name + ' ', getChatHostInput(host));
    }
    getChatHostInput(host)?.focus();
  }

  return { open, list, value, error, help, selected, choices, complete };
}
