import type { EditorElementNode, EditorNode, KickEditor, KickEditorElement } from '~/types/editor';

const zeroWidthCharacters = /[\u200B-\u200D\u2060\uFEFF]/gu;

export function getChatInput(): KickEditorElement | null {
  return document.querySelector<KickEditorElement>('#chat-input-wrapper [contenteditable]');
}

export function readEditorText(input: HTMLElement): string {
  const copy = input.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('img').forEach((image): void => {
    const label = image.alt || image.title;
    image.replaceWith(label ? document.createTextNode(label) : document.createTextNode(''));
  });
  return (copy.textContent ?? '').replace(zeroWidthCharacters, '').trim();
}

function notifyEditorChange(input: KickEditorElement): void {
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function isEditorElementNode(node: EditorElementNode | EditorNode | undefined): node is EditorElementNode {
  return Boolean(node && 'clear' in node && 'getFirstChild' in node && 'selectStart' in node);
}

export function replaceEditorText(editor: KickEditor, value: string): void {
  editor.update(() => {
    const state = editor._pendingEditorState ?? editor._editorState;
    const root = state._nodeMap?.get('root');
    if (!isEditorElementNode(root)) return;

    const paragraph = root.getFirstChild();
    if (!paragraph) return;

    paragraph.clear();
    paragraph.selectStart().insertText(value);
  });
}

export function setEditorText(value: string, input: KickEditorElement | null = getChatInput()): void {
  const editor = input?.__lexicalEditor;
  if (!input) return;

  if (!editor) {
    input.textContent = value;
    notifyEditorChange(input);
    return;
  }

  const replace = (): void => replaceEditorText(editor, value);

  if (editor._editorState._selection) replace();
  else editor.focus(replace, { defaultSelection: 'rootEnd' });
}
