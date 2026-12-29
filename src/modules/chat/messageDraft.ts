import { readEditorText, setEditorText } from '~/common/chat/chatEditor';
import type { EditorState, KickEditor, KickEditorElement } from '~/types/editor';

export interface MessageDraft {
  text: string;
  editor?: KickEditor;
  state?: EditorState;
}

export function captureDraft(input: KickEditorElement, text = readEditorText(input)): MessageDraft {
  const editor = input.__lexicalEditor;
  return {
    text,
    editor,
    state: editor?.getEditorState?.() ?? editor?._editorState,
  };
}

/** Returns true when Kick restored the rich state and focused the editor. */
export function restoreDraft(input: KickEditorElement, draft: MessageDraft): boolean {
  if (draft.editor && draft.editor === input.__lexicalEditor && draft.state && draft.editor.setEditorState) {
    try {
      draft.editor.setEditorState(draft.state);
      draft.editor.focus();
      return true;
    } catch {
      // Fall back to text if Kick replaces the editor state.
    }
  }
  setEditorText(draft.text, input);
  return false;
}
