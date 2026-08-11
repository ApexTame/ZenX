function normalizeText(value: string | null): string {
  return value?.replace(/\s+/gu, ' ').trim().toLocaleLowerCase() ?? '';
}

function getButtonLabel(button: HTMLButtonElement): string {
  return normalizeText(
    `${button.getAttribute('aria-label') ?? ''} ${button.getAttribute('title') ?? ''} ${button.textContent ?? ''}`,
  );
}

export function isGiftSubscriptionLabel(value: string): boolean {
  const label = normalizeText(value);
  return label.includes('gift') && (label.includes('sub') || label.includes('subscription'));
}

function findGiftButton(container: ParentNode): HTMLButtonElement | null {
  return (
    Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((button) => {
      return isGiftSubscriptionLabel(getButtonLabel(button));
    }) ?? null
  );
}

function findUserProfileCard(username: string): HTMLElement | null {
  const normalizedUsername = username.toLocaleLowerCase();
  return (
    Array.from(document.querySelectorAll<HTMLElement>('#user-identity, .base-floating-card.user-profile')).find(
      (card) =>
        Array.from(card.querySelectorAll<HTMLElement>('a[title], a[rel="noreferrer"]')).some(
          (link) => normalizeText(link.textContent) === normalizedUsername,
        ),
    ) ?? null
  );
}

function clickButton(button: HTMLButtonElement): void {
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
}

function openChannelGiftDialog(): void {
  const subscribeButton = document.querySelector<HTMLButtonElement>('button[data-testid="sub-button"]');
  if (!subscribeButton) return;
  clickButton(subscribeButton);

  let attempts = 0;
  const findDialogAction = (): void => {
    const giftButton = findGiftButton(document);
    if (giftButton && giftButton !== subscribeButton) {
      clickButton(giftButton);
      return;
    }
    attempts += 1;
    if (attempts < 12) window.setTimeout(findDialogAction, 100);
  };
  window.setTimeout(findDialogAction, 50);
}

export function openGiftSubscription(username: string): void {
  const profileCard = findUserProfileCard(username);
  const profileGiftButton = profileCard ? findGiftButton(profileCard) : null;
  if (profileGiftButton) {
    clickButton(profileGiftButton);
    return;
  }
  openChannelGiftDialog();
}
