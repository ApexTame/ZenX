import { getChatInput, readEditorText, setEditorText } from '~/common/editor';
import type { EditorState, KickEditor } from '~/types/editor';

const sendButtonSelector = '#chat-input-wrapper #send-message-button, #send-message-button';

interface QuickSendDraft {
  text: string;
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
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

function restoreDraft(draft: QuickSendDraft): void {
  const input = getChatInput();
  if (!input || readEditorText(input)) return;

  if (draft.editor && draft.state && draft.editor.setEditorState) {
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

function sendAndKeepText(draft: QuickSendDraft): void {
  const button = document.querySelector<HTMLButtonElement>(sendButtonSelector);
  if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;

  button.click();
  window.setTimeout(() => restoreDraft(draft), 0);
  window.setTimeout(() => restoreDraft(draft), 50);
}

export function mountQuickSendMessage(): () => void {
  const handleKeydown = (event: KeyboardEvent): void => {
    if (!isQuickSendShortcut(event) || !(event.target instanceof Node)) return;

    const input = getChatInput();
    if (!input?.contains(event.target)) return;

    const draft = captureDraft();
    if (!draft?.text) return;

    const button = document.querySelector<HTMLButtonElement>(sendButtonSelector);
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    sendAndKeepText(draft);
  };

  window.addEventListener('keydown', handleKeydown, true);

  return (): void => {
    window.removeEventListener('keydown', handleKeydown, true);
  };
}
