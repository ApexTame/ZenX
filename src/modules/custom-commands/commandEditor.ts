import { setEditorText } from '~/common/editor';

export function replaceCommandInput(value: string): void {
  setEditorText(value);
}

/** Replace only the command token while preserving any arguments the user typed. */
export function replaceCommandToken(value: string, commandName: string): string {
  const match = value.match(/^(\s*)\/([^\s]*)([\s\S]*)$/u);
  if (!match) return value;

  const leadingWhitespace = match[1] ?? '';
  const remainder = match[3] ?? '';
  const separator = remainder.length > 0 && !/^\s/u.test(remainder) ? ' ' : remainder.length === 0 ? ' ' : '';
  return `${leadingWhitespace}/${commandName}${separator}${remainder}`;
}

export function completeCommandInput(commandName: string): void {
  const input = document.querySelector<HTMLElement>('#chat-input-wrapper [contenteditable]');
  if (!input) return;

  const currentValue = input.textContent ?? '';
  const completedValue = replaceCommandToken(currentValue, commandName);
  if (completedValue === currentValue) return;

  replaceCommandInput(completedValue);
}
