const rejectDelay = 1_000;

export function findRaidRejectButton(pageDocument: Document): HTMLButtonElement | null {
  return (
    [...pageDocument.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => !button.disabled && button.textContent?.trim() === 'Reject',
    ) ?? null
  );
}

export function startAutoLeaveRaids(pageDocument: Document = document): () => void {
  let animationFrame = 0;
  let rejectTimer = 0;

  const synchronize = (): void => {
    animationFrame = 0;
    if (rejectTimer) return;

    const rejectButton = findRaidRejectButton(pageDocument);
    if (!rejectButton) return;

    rejectTimer = window.setTimeout((): void => {
      rejectTimer = 0;
      if (rejectButton.isConnected && !rejectButton.disabled && rejectButton.textContent?.trim() === 'Reject') {
        rejectButton.click();
      }
    }, rejectDelay);
  };

  const schedule = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(synchronize);
  };

  synchronize();
  const observer = new MutationObserver(schedule);
  observer.observe(pageDocument.body, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (rejectTimer) window.clearTimeout(rejectTimer);
  };
}
