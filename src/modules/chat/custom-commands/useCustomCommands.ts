import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { setEditorText } from '~/common/chat/chatEditor';
import { appendChatEvent } from '~/common/chat/chatFeed';
import { getChatHostInput } from '~/common/chat/chatHost';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { watchReactHost } from '~/composables/UseReactHook';
import type { KickEditorElement } from '~/types/editor';
import { log } from '~/lib/logger';
import { commandSuggestions, findCommand, readCommand } from './commandRegistry';
import { parseNukeCommand } from './commands/nuke/parse';
import { getNukeDefaults, NUKE_ENABLED } from './commands/nuke/settings';
import type { NukePreview } from './commands/nuke/types';
import { useNuke } from './commands/nuke/useNuke';
import { generateRegex } from './commands/regex/regexCommand';
import { nativeCommandMenu, watchCommandList } from './nativeCommandMenu';
import type { ChatCommand } from './types';

function claimKey(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function isCommandNameOnly(text: string): boolean {
  return /^\s*\/\S*\s*$/u.test(text);
}

export function useCustomCommands() {
  const { host, moderation, timeline } = useChatContext();
  const enabled = useToggleSetting(NUKE_ENABLED);
  const { engine, snapshot: nukeSnapshot } = useNuke(enabled);
  const [input, setInput] = useState<KickEditorElement | null>(null);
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
    if (!value.trimStart().startsWith('/')) return [];
    return commandSuggestions(value, moderation.access.canModerate, enabled);
  }, [enabled, error, knownCommand, moderation.access.canModerate, value]);

  const nukePreview = useMemo<NukePreview | null>(() => {
    if (!enabled || !engine || !moderation.access.canModerate) return null;
    if (!typedCommand || typedCommand.name !== 'nuke') return null;
    const args = typedCommand.argumentsText.trim();
    if (!args) return null;

    const parsed = parseNukeCommand(args, getNukeDefaults());
    if (parsed.kind !== 'run') return null;
    return engine.preview(parsed.request, moderation.canModerate);
  }, [enabled, engine, moderation, typedCommand]);

  useEffect(() => {
    mountedRef.current = true;
    return (): void => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const matchedInputs = new Set<KickEditorElement>();
    const stop = watchReactHost(
      (props, fiber) => {
        if (props['data-testid'] !== 'chat-input' || !(fiber.stateNode instanceof HTMLElement)) return false;
        const chatContainer = host.closest('#channel-chatroom, #chatroom');
        if (!chatContainer) return fiber.stateNode === getChatHostInput(host);
        return fiber.stateNode.closest('#channel-chatroom, #chatroom') === chatContainer;
      },
      (element) => {
        const nextInput = element as KickEditorElement;
        matchedInputs.add(nextInput);
        setInput(nextInput);
        return (): void => {
          matchedInputs.delete(nextInput);
          const surviving = active ? ([...matchedInputs].at(-1) ?? null) : null;
          setInput((current) => (current === nextInput ? surviving : current));
        };
      },
      host.ownerDocument,
    );
    return (): void => {
      active = false;
      stop();
    };
  }, [host]);

  useEffect(() => {
    const resetState = (): void => {
      setValue('');
      setError(null);
      setHelp(null);
      setSelected(null);
      setDismissed(false);
    };

    if (!input) {
      resetState();
      return;
    }

    let previousText = '';
    function syncInput(forceReset = false): void {
      const text = input?.textContent ?? '';
      // Skip React state updates for normal non-command messages while matching readCommand()'s trimStart() semantics.
      if (!text.trimStart().startsWith('/')) {
        if (!previousText && !forceReset) return;
        previousText = '';
        resetState();
        return;
      }
      if (text === previousText && !forceReset) return;
      previousText = text;
      setValue(text);
      setError(null);
      setHelp(null);
      setSelected(null);
      setDismissed(false);
    }

    const onInputChange = (): void => syncInput();
    input.addEventListener('input', onInputChange);
    syncInput(true);
    const editor = input.__lexicalEditor;
    const unsubscribeEditor = editor?.registerUpdateListener?.(onInputChange);
    return (): void => {
      input.removeEventListener('input', onInputChange);
      unsubscribeEditor?.();
    };
  }, [input]);

  const open = Boolean(input && value.trimStart().startsWith('/') && choices.length && !dismissed);
  useEffect(() => {
    if (!open) return;
    let active = true;
    const matchedLists = new Set<HTMLElement>();
    const stop = watchCommandList(host, (element) => {
      matchedLists.add(element);
      setList(element);
      return (): void => {
        matchedLists.delete(element);
        const surviving = active ? ([...matchedLists].at(-1) ?? null) : null;
        setList((current) => (current === element ? surviving : current));
      };
    });
    return (): void => {
      active = false;
      stop();
    };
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
    if (!text.trimStart().startsWith('/')) return;
    const menu = list ? nativeCommandMenu(list) : null;
    const nameOnly = isCommandNameOnly(text);

    const showError = (message: string): void => {
      setError(message);
      setDismissed(false);
      menu?.show();
    };

    const completeCommand = (command: ChatCommand): void => {
      setEditorText('/' + command.name + ' ', input);
      setSelected(null);
    };

    if (event.key === 'Escape') {
      setDismissed(true);
      return;
    }
    if (event.key === 'Tab' && nameOnly && choices.length && (selected !== null || choices.length === 1)) {
      claimKey(event);
      completeCommand(choices[selected ?? 0]!);
      return;
    }
    if (menu && choices.length && event.key === 'ArrowUp') {
      const rows = menu.rows();
      const atFirstNativeRow = rows.length > 0 && menu.selected(rows[0]!);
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
      completeCommand(choices[selected]!);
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
        navigator.clipboard.writeText(pattern).then(
          () => {
            if (!mountedRef.current || !chatInput.isConnected) return;
            const message = 'Regex copied: ' + pattern;
            timeline.update((items) =>
              appendChatEvent(items, { kind: 'system', id: crypto.randomUUID(), text: message }),
            );
            if (chatInput.textContent === text) setEditorText('', chatInput);
          },
          () => {
            if (mountedRef.current && chatInput.textContent === text) showError('Could not copy. Regex: ' + pattern);
          },
        );
        return;
      }

      if (!engine) {
        log.info('[Nuke] Ignored command: unavailable outside live channel chat', { command: command.name });
        return;
      }

      if (command.name === 'undo') {
        const trimmed = argumentsText.trim();
        const match = /^#?(\d+)$/u.exec(trimmed);
        if (trimmed && !match) {
          log.info('[Nuke] Ignored /undo command: invalid batch id', { argumentsText });
          return;
        }
        engine.undo(match ? Number(match[1]) : null);
      } else {
        const nukeCommand = parseNukeCommand(argumentsText, getNukeDefaults());
        if (nukeCommand.kind === 'error') {
          log.info('[Nuke] Ignored /nuke command', { argumentsText, reason: nukeCommand.error });
          setHelp(command);
          setError(null);
          setDismissed(false);
          menu?.show();
          return;
        }
        if (nukeCommand.kind === 'stop') engine.stop(nukeCommand.id);
        else if (nukeCommand.kind === 'status') engine.status();
        else if (nukeCommand.kind === 'undo') engine.undo(nukeCommand.id);
        else engine.run(nukeCommand.request);
      }

      setEditorText('', input);
    } catch (problem) {
      const detail = problem instanceof Error ? problem.message : 'Could not run this command.';
      if (command.name === 'nuke' || command.name === 'undo') {
        log.info('[Nuke] Command did not run', { command: command.name, detail });
        return;
      }
      showError(detail);
    }
  });

  useEffect(() => {
    if (!input) return;
    const ownerWindow = input.ownerDocument.defaultView;
    ownerWindow?.addEventListener('keydown', onKeyDown, true);
    return (): void => ownerWindow?.removeEventListener('keydown', onKeyDown, true);
  }, [input]);

  const stopNuke = useCallback(
    (id: number | null): void => {
      try {
        engine?.stop(id);
      } catch {
        // Ignore already-stopped watches triggered from the status bar.
      }
    },
    [engine],
  );

  const undoNuke = useCallback(
    (id: number | null): void => {
      try {
        engine?.undo(id);
      } catch (problem) {
        log.info('[Nuke] Undo skipped', {
          id,
          detail: problem instanceof Error ? problem.message : 'Could not undo nuke.',
        });
      }
    },
    [engine],
  );

  function complete(name: string): void {
    const target = input ?? getChatHostInput(host);
    if (target && isCommandNameOnly(target.textContent ?? '')) {
      setEditorText('/' + name + ' ', target);
    }
    target?.focus();
  }

  return {
    open,
    list,
    value,
    error,
    help,
    selected,
    choices,
    nukePreview,
    nukeSnapshot,
    stopNuke,
    undoNuke,
    complete,
  };
}
