import type { KickEditorElement } from '~/types/editor';

function getInput(): KickEditorElement | null {
  return document.querySelector<KickEditorElement>('#chat-input-wrapper [contenteditable]');
}

let pendingCompletion: string | null = null;

export function replaceCommandInput(value: string): void {
  const input = getInput();
  const editor = input?.__lexicalEditor;
  if (!input || !editor) return;

  const replace = (): void => {
    editor.update(() => {
      const selection = (editor._pendingEditorState ?? editor._editorState)._selection;
      const textNode = selection?.anchor.getNode?.();
      if (!selection || !textNode) return;

      selection.setTextNodeRange(textNode, 0, textNode, textNode.getTextContent().length);
      selection.insertText(value);
    });
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
  };

  if (editor._editorState._selection) replace();
  else editor.focus(replace, { defaultSelection: 'rootEnd' });
}

export function completeCommandInput(commandName: string): void {
  if (pendingCompletion === commandName) return;
  pendingCompletion = commandName;
  replaceCommandInput(`/${commandName} `);
  window.setTimeout(() => {
    pendingCompletion = null;
  });
}
