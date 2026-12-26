import { findReactComponent } from '~/composables/UseReactHook';
import { getChatHostFiber, watchChatInputs } from '~/common/chat/chatHost';
import { readEditorText, setEditorText } from '~/common/chat/chatEditor';
import type { EditorState, KickEditor, KickEditorElement } from '~/types/editor';

interface QuickSendDraft {
  text: string;
  route: string;
  editor?: KickEditor;
  state?: EditorState;
}

export function isQuickSendShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'isComposing'>,
): boolean {
  return (
    event.key === 'Enter' && event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !event.isComposing
  );
}

function captureDraft(input: KickEditorElement): QuickSendDraft {
  const editor = input.__lexicalEditor;
  return {
    text: readEditorText(input),
    route: input.ownerDocument.location.href,
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

function restoreDraft(input: KickEditorElement, draft: QuickSendDraft): void {
  if (!input.isConnected || input.ownerDocument.location.href !== draft.route || readEditorText(input)) return;

  if (draft.editor && draft.editor === input.__lexicalEditor && draft.state && draft.editor.setEditorState) {
    try {
      draft.editor.setEditorState(draft.state);
      draft.editor.focus();
      return;
    } catch {
      // Fall back to text insertion when Kick changes its editor implementation.
    }
  }

  setEditorText(draft.text, input);
  input.focus();
}

export function mountQuickSendMessage(): () => void {
  return watchChatInputs(({ input, host }) => {
    const pageWindow = host.ownerDocument.defaultView;
    if (!pageWindow) return (): void => undefined;
    const restoreTimers = new Set<number>();
    const handleKeydown = (event: KeyboardEvent): void => {
      if (!isQuickSendShortcut(event) || !(event.target instanceof Node)) return;

      if (!input.contains(event.target)) return;

      const draft = captureDraft(input);
      if (!draft.text) return;

      const button = findReactComponent<Record<string, unknown>>(
        (fiber) => fiber.type === 'button' && fiber.memoizedProps?.id === 'send-message-button',
        getChatHostFiber(host),
      )?.stateNode;
      if (
        !(button instanceof HTMLButtonElement) ||
        !button.isConnected ||
        button.disabled ||
        button.getAttribute('aria-disabled') === 'true'
      )
        return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      restoreTimers.forEach((timer) => pageWindow.clearTimeout(timer));
      restoreTimers.clear();
      button.click();
      for (const delay of [0, 50]) {
        const timer = pageWindow.setTimeout(() => {
          restoreTimers.delete(timer);
          restoreDraft(input, draft);
        }, delay);
        restoreTimers.add(timer);
      }
    };

    host.addEventListener('keydown', handleKeydown, true);

    return (): void => {
      host.removeEventListener('keydown', handleKeydown, true);
      restoreTimers.forEach((timer) => pageWindow.clearTimeout(timer));
      restoreTimers.clear();
    };
  });
}
