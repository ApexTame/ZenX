import { findReactHost } from '~/composables/UseReactHook';
import { getChatInput, readEditorText, setEditorText } from '~/common/chat/chatEditor';
import type { EditorState, KickEditor } from '~/types/editor';

interface QuickSendDraft {
  text: string;
  input: HTMLElement;
  route: string;
  editor?: KickEditor;
  state?: EditorState;
}

export function isQuickSendShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>,
): boolean {
  return event.key === 'Enter' && event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

function captureDraft(): QuickSendDraft | null {
  const input = getChatInput();
  if (!input) return null;

  const editor = input.__lexicalEditor;
  return {
    text: readEditorText(input),
    input,
    route: window.location.href,
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

function restoreDraft(draft: QuickSendDraft): void {
  const input = getChatInput();
  if (!input || input !== draft.input || window.location.href !== draft.route || readEditorText(input)) return;

  if (draft.editor && draft.editor === input.__lexicalEditor && draft.state && draft.editor.setEditorState) {
    try {
      draft.editor.setEditorState(draft.state);
      draft.editor.focus();
      return;
    } catch {
      // Fall back to text insertion when Kick changes its editor implementation.
    }
  }

  setEditorText(draft.text);
  input.focus();
}

export function mountQuickSendMessage(): () => void {
  const restoreTimers = new Set<number>();
  const handleKeydown = (event: KeyboardEvent): void => {
    if (!isQuickSendShortcut(event) || !(event.target instanceof Node)) return;

    const input = getChatInput();
    if (!input?.contains(event.target)) return;

    const draft = captureDraft();
    if (!draft?.text) return;

    const button = findReactHost((props) => props.id === 'send-message-button');
    if (!(button instanceof HTMLButtonElement) || button.disabled || button.getAttribute('aria-disabled') === 'true')
      return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    restoreTimers.forEach((timer) => window.clearTimeout(timer));
    restoreTimers.clear();
    button.click();
    for (const delay of [0, 50]) {
      const timer = window.setTimeout(() => {
        restoreTimers.delete(timer);
        restoreDraft(draft);
      }, delay);
      restoreTimers.add(timer);
    }
  };

  window.addEventListener('keydown', handleKeydown, true);

  return (): void => {
    window.removeEventListener('keydown', handleKeydown, true);
    restoreTimers.forEach((timer) => window.clearTimeout(timer));
    restoreTimers.clear();
  };
}
