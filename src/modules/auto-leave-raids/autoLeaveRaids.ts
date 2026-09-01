const rejectDelay = 1_000;

export function findRaidRejectButton(pageDocument: Document): HTMLButtonElement | null {
  return (
    [...pageDocument.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => !button.disabled && button.textContent?.trim() === 'Reject',
    ) ?? null
  );
}

export function startAutoLeaveRaids(pageDocument: Document = document): () => void {
  let rejectTimer = 0;

  const synchronize = (): void => {
    if (rejectTimer) return;
    if (!findRaidRejectButton(pageDocument)) return;

    rejectTimer = window.setTimeout((): void => {
      rejectTimer = 0;
      findRaidRejectButton(pageDocument)?.click();
    }, rejectDelay);
  };

  synchronize();
  const observer = new MutationObserver(synchronize);
  observer.observe(pageDocument.body, {
    attributeFilter: ['disabled'],
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });

  return (): void => {
    observer.disconnect();
    if (rejectTimer) window.clearTimeout(rejectTimer);
  };
}
