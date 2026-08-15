const SETTINGS_TEXT_PATTERN = /\b(?:chat\s+)?settings?\b/iu;

export function isChatSettingsControl(description: string, controls: string | null): boolean {
  return controls === 'chat-settings-panel' || SETTINGS_TEXT_PATTERN.test(description);
}

function getChatInput(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#chat-input-wrapper');
}

function getActionSlot(element: HTMLElement, actionContainer: HTMLElement): HTMLElement | null {
  let slot = element;
  while (slot.parentElement && slot.parentElement !== actionContainer) slot = slot.parentElement;
  return slot.parentElement === actionContainer ? slot : null;
}

function findSettingsSlot(actionContainer: HTMLElement, sendButton: HTMLElement): HTMLElement | null {
  const settingsButton = Array.from(actionContainer.querySelectorAll<HTMLElement>('button')).find((button) => {
    if (button === sendButton) return false;
    const description = [
      button.id,
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
      button.getAttribute('data-tooltip'),
      button.getAttribute('aria-controls'),
    ]
      .filter((value): value is string => Boolean(value))
      .join(' ');
    return isChatSettingsControl(description, button.getAttribute('aria-controls'));
  });
  if (settingsButton) return getActionSlot(settingsButton, actionContainer);

  const sendSlot = getActionSlot(sendButton, actionContainer);
  if (!sendSlot) return null;
  let candidate = sendSlot.previousElementSibling;
  while (candidate?.classList.contains('zenx-mod-logs-button-container')) {
    candidate = candidate.previousElementSibling;
  }
  return candidate instanceof HTMLElement && candidate.querySelector('button') ? candidate : null;
}

export function getModLoggerButtonMount(): HTMLElement | null {
  const wrapper = getChatInput();
  const chat = wrapper?.closest<HTMLElement>('#channel-chatroom') ?? wrapper?.parentElement;
  const sendButton =
    wrapper?.querySelector<HTMLElement>('#send-message-button') ??
    chat?.querySelector<HTMLElement>('#send-message-button');
  if (!wrapper || !sendButton || !(sendButton.parentElement instanceof HTMLElement)) return null;

  const actionContainer = sendButton.parentElement;
  const existing = actionContainer.querySelector<HTMLElement>(':scope > .zenx-mod-logs-button-container');
  const mount = existing ?? document.createElement('span');
  const insertBefore = findSettingsSlot(actionContainer, sendButton) ?? sendButton;
  mount.className = 'zenx-mod-logs-button-container';
  if (mount.parentElement !== actionContainer || mount.nextElementSibling !== insertBefore) {
    actionContainer.insertBefore(mount, insertBefore);
  }
  return mount;
}
