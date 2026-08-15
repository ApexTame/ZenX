import type { KickEditorElement } from '~/types/editor';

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

export function dispatchEditorInput(input: KickEditorElement, value: string): void {
  const event =
    typeof InputEvent === 'function'
      ? new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' })
      : new Event('input', { bubbles: true });
  input.dispatchEvent(event);
}

export function setEditorText(value: string): void {
  const input = getChatInput();
  const editor = input?.__lexicalEditor;
  if (!input) return;

  if (!editor) {
    input.textContent = value;
    dispatchEditorInput(input, value);
    return;
  }

  const replace = (): void => {
    editor.update(() => {
      const state = editor._pendingEditorState ?? editor._editorState;
      const selection = state._selection;
      if (!selection) return;

      if (selection.selectAll) {
        selection.selectAll();
      } else {
        const textNode = selection.anchor.getNode?.();
        if (!textNode || selection.anchor.type !== 'text') return;
        selection.setTextNodeRange(textNode, 0, textNode, textNode.getTextContent().length);
      }
      selection.insertText(value);
    });
    dispatchEditorInput(input, value);
  };

  if (editor._editorState._selection) replace();
  else editor.focus(replace, { defaultSelection: 'rootEnd' });
}

export function insertEditorText(value: string): void {
  if (!value) return;

  const input = getChatInput();
  const editor = input?.__lexicalEditor;
  if (!input || !editor) return;

  const insert = (): void => {
    editor.update(() => {
      const state = editor._pendingEditorState ?? editor._editorState;
      const selection = state._selection;
      if (!selection) return;
      selection.insertText(value);
    });
    dispatchEditorInput(input, value);
  };

  if (editor._editorState._selection) insert();
  else editor.focus(insert, { defaultSelection: 'rootEnd' });
}
