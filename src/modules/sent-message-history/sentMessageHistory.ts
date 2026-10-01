import { getChatInput, readEditorText, setEditorText } from '~/common/chat/chatEditor';
import { getKickRoute } from '~/common/kickRoute';
import type { EditorState, KickEditor, KickEditorElement } from '~/types/editor';

interface MessageDraft {
  text: string;
  editor?: KickEditor;
  state?: EditorState;
}

const historyLimit = 50;

function captureDraft(input: KickEditorElement): MessageDraft {
  const editor = input.__lexicalEditor;
  return {
    text: readEditorText(input),
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

function restoreDraft(input: KickEditorElement, draft: MessageDraft): void {
  if (draft.editor && draft.editor === input.__lexicalEditor && draft.state && draft.editor.setEditorState) {
    try {
      draft.editor.setEditorState(draft.state);
      draft.editor.focus();
      return;
    } catch {
      // Fall back to text if Kick replaces the editor state.
    }
  }
  setEditorText(draft.text);
}

function suggestionsOpen(input: HTMLElement): boolean {
  if (readEditorText(input).startsWith('/')) return true;
  return [...document.querySelectorAll<HTMLElement>('.zenx-emote-suggestions, #chat-emote-suggestion-panel')].some(
    (panel) => panel.getBoundingClientRect().height > 0,
  );
}

export function startSentMessageHistory(): () => void {
  const histories = new Map<string, MessageDraft[]>();
  let activeRoute = '';
  let index = -1;
  let draft: MessageDraft | null = null;

  const syncRoute = (): string => {
    const channel = getKickRoute(location.pathname, location.search, location.hostname).channelSlug;
    const route = channel ? channel.toLocaleLowerCase() : `${location.hostname}${location.pathname}`;
    if (route !== activeRoute) {
      activeRoute = route;
      index = -1;
      draft = null;
    }
    return route;
  };

  const remember = (input: KickEditorElement): void => {
    const message = captureDraft(input);
    if (!message.text) return;
    const route = syncRoute();
    const history = histories.get(route) ?? [];
    if (history.at(-1)?.text !== message.text) {
      history.push(message);
      if (history.length > historyLimit) history.shift();
      histories.set(route, history);
    }
    index = -1;
    draft = null;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.target instanceof Node)) return;
    const input = getChatInput();
    if (!input?.contains(event.target) || event.isComposing) return;

    if (event.key === 'Enter') {
      if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !suggestionsOpen(input)) {
        remember(input);
      }
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || suggestionsOpen(input)) return;

    const history = histories.get(syncRoute());
    if (!history?.length || (index === -1 && event.key === 'ArrowDown')) return;

    if (event.key === 'ArrowUp') {
      if (index === -1) draft = captureDraft(input);
      index = index === -1 ? history.length - 1 : Math.max(0, index - 1);
      restoreDraft(input, history[index]);
    } else {
      index += 1;
      restoreDraft(input, index < history.length ? history[index] : (draft ?? { text: '' }));
      if (index === history.length) index = -1;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const onClick = (event: MouseEvent): void => {
    const button =
      event.target instanceof Element ? event.target.closest<HTMLButtonElement>('#send-message-button') : null;
    const input = getChatInput();
    if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true' && input) remember(input);
  };

  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('click', onClick, true);
  return (): void => {
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('click', onClick, true);
  };
}
