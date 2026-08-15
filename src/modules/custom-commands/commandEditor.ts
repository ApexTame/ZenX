import { setEditorText } from '~/common/editor';

let pendingCompletion: string | null = null;

export function replaceCommandInput(value: string): void {
  setEditorText(value);
}

export function completeCommandInput(commandName: string): void {
  if (pendingCompletion === commandName) return;
  pendingCompletion = commandName;
  replaceCommandInput(`/${commandName} `);
  window.setTimeout(() => {
    pendingCompletion = null;
  });
}
