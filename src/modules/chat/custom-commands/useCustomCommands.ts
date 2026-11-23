import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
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

function claimKey(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function isCommandNameOnly(text: string): boolean {
  return /^\/\S*\s*$/u.test(text);
}

export function useCustomCommands() {
  const { host, moderation, timeline } = useChatContext();
  const enabled = useToggleSetting(NUKE_ENABLED);
  const nuke = useNuke(enabled);
  const [input, setInput] = useState<HTMLElement | null>(null);
  const [list, setList] = useState<HTMLElement | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState<ChatCommand | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const mountedRef = useRef(true);

  const typedCommand = readCommand(value);
  const knownCommand = findCommand(typedCommand?.name ?? '');
  const choices = useMemo(() => {
    if (error && knownCommand) return [knownCommand];
    if (!value.startsWith('/')) return [];
    return commandSuggestions(value, moderation.access.canModerate, enabled);
  }, [enabled, error, knownCommand, moderation.access.canModerate, value]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  const onKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (!input || !(event.target instanceof Node) || !input.contains(event.target) || event.isComposing) return;
    const text = input.textContent ?? '';
    const menu = list ? nativeCommandMenu(list) : null;
    const nameOnly = isCommandNameOnly(text);

    const showError = (message: string): void => {
      setError(message);
      setDismissed(false);
      menu?.show();
    };

    const completeCommand = (command: ChatCommand): void => {
      setEditorText('/' + command.name + ' ', getChatHostInput(host));
      setSelected(null);
    };

    if (event.key === 'Escape') {
      setDismissed(true);
      return;
    }
    if (event.key === 'Tab' && nameOnly && choices.length && (selected !== null || choices.length === 1)) {
      claimKey(event);
      completeCommand(choices[selected ?? 0]);
      return;
    }
    if (menu && choices.length && event.key === 'ArrowUp') {
      const rows = menu.rows();
      const atFirstNativeRow = rows.length > 0 && menu.selected(rows[0]);
      const nativeHasSelection = rows.some(menu.selected);
      if (selected !== null || !nativeHasSelection || atFirstNativeRow) {
        claimKey(event);
        setSelected(selected === null ? choices.length - 1 : Math.max(0, selected - 1));
        menu.select(-1);
        return;
      }
    }
    if (menu && event.key === 'ArrowDown' && selected !== null) {
      claimKey(event);
      if (selected + 1 < choices.length) {
        setSelected(selected + 1);
      } else {
        setSelected(null);
        menu.select(0);
      }
      return;
    }

    const plainEnter = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (!plainEnter) return;
    if (selected !== null && nameOnly && choices[selected]) {
      claimKey(event);
      completeCommand(choices[selected]);
      return;
    }

    const parsed = readCommand(text);
    const command = findCommand(parsed?.name ?? '');
    if (!parsed || !command) return;

    claimKey(event);
    try {
      const canModerate = moderation.access.canModerate;
      if (command.moderatorOnly && !canModerate) throw new Error('Moderator access is required.');
      if ((command.name === 'nuke' || command.name === 'undo') && !enabled) {
        throw new Error('Enable the Nuke command in settings first.');
      }

      const { argumentsText } = parsed;
      if (command.name === 'help' || (!argumentsText.trim() && command.name !== 'undo')) {
        const target =
          command.name === 'help' && argumentsText.trim()
            ? findCommand(argumentsText.trim().replace(/^\//u, ''))
            : command;
        if (!target || (target.moderatorOnly && !canModerate)) {
          throw new Error('Unknown command. Use /help nuke or /help regex.');
        }
        setHelp(target);
        setError(null);
        setDismissed(false);
        menu?.show();
        return;
      }

      if (command.name === 'regex') {
        const pattern = generateRegex(argumentsText);
        if (!navigator.clipboard) throw new Error('Clipboard is unavailable. Regex: ' + pattern);
        const chatInput = input;
        void navigator.clipboard.writeText(pattern).then(
          () => {
            if (!mountedRef.current || !chatInput.isConnected) return;
            const message = 'Regex copied: ' + pattern;
            timeline.update((items) =>
              appendChatEvent(items, { kind: 'system', id: crypto.randomUUID(), text: message }),
            );
            if (chatInput.textContent === text) setEditorText('', getChatHostInput(host));
          },
          () => {
            if (mountedRef.current && chatInput.textContent === text) showError('Could not copy. Regex: ' + pattern);
          },
        );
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
        const nukeInput = readNukeInput(argumentsText, getNukeDefaults());
        if (nukeInput.error) throw new Error(nukeInput.error);
        controller.run(nukeInput.request);
      }
      setEditorText('', getChatHostInput(host));
    } catch (problem) {
      showError(problem instanceof Error ? problem.message : 'Could not run this command.');
    }
  });

  useEffect(() => {
    if (!input) return;
    const ownerWindow = input.ownerDocument.defaultView;
    ownerWindow?.addEventListener('keydown', onKeyDown, true);
    return () => ownerWindow?.removeEventListener('keydown', onKeyDown, true);
  }, [input]);

  function complete(name: string): void {
    if (isCommandNameOnly(input?.textContent ?? '')) {
      setEditorText('/' + name + ' ', getChatHostInput(host));
    }
    getChatHostInput(host)?.focus();
  }

  return { open, list, value, error, help, selected, choices, complete };
}
