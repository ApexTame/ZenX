export function getModLoggerButtonMount(pageDocument: Document = document): HTMLElement | null {
  const sendButton =
    pageDocument.querySelector<HTMLElement>('#chat-input-wrapper #send-message-button') ??
    pageDocument.querySelector<HTMLElement>('#send-message-button');
  const actions = sendButton?.parentElement;
  if (!actions || !sendButton) return null;

  const existing = actions.querySelector<HTMLElement>(':scope > .zenx-mod-logs-button-container');
  const mount = existing ?? pageDocument.createElement('span');
  mount.className = 'zenx-mod-logs-button-container';
  if (mount.parentElement !== actions || mount.nextElementSibling !== sendButton) {
    actions.insertBefore(mount, sendButton);
  }
  return mount;
}
