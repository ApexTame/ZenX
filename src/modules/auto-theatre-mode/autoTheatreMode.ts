function getInactiveTheatrePlayer(pageDocument: Document): HTMLElement | null {
  return pageDocument.querySelector<HTMLElement>("[data-theatre='false']");
}

export function getInactiveTheatreButton(pageDocument: Document): HTMLButtonElement | null {
  const player = getInactiveTheatrePlayer(pageDocument);
  return player?.querySelector<HTMLButtonElement>("[data-testid='video-player-theatre-mode']") ?? null;
}

export function enterTheatreModeOnce(pageDocument: Document, enteredPlayers: WeakSet<HTMLElement>): boolean {
  const player = getInactiveTheatrePlayer(pageDocument);
  if (!player || enteredPlayers.has(player)) return false;

  const theatreButton = player.querySelector<HTMLButtonElement>("[data-testid='video-player-theatre-mode']");
  if (!theatreButton) return false;

  enteredPlayers.add(player);
  theatreButton.click();
  return true;
}

export function startAutoTheatreMode(pageDocument: Document = document): () => void {
  let animationFrame = 0;
  const enteredPlayers = new WeakSet<HTMLElement>();

  const synchronize = (): void => {
    animationFrame = 0;
    enterTheatreModeOnce(pageDocument, enteredPlayers);
  };

  const schedule = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(synchronize);
  };

  synchronize();
  const observer = new MutationObserver(schedule);
  observer.observe(pageDocument.documentElement, {
    attributes: true,
    attributeFilter: ['data-theatre'],
    childList: true,
    subtree: true,
  });

  return (): void => {
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
  };
}
