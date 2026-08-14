/* eslint-disable react-refresh/only-export-components */
import { createRoot } from 'react-dom/client';
import ZenXIcon from '~/assets/Icons/global/ZenXIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { openSettings } from '~/store/settings';

function SettingsButton(): React.JSX.Element {
  return (
    <Tooltip content="ZenX" placement="bottom">
      <button className="zenx-settings-button" aria-label="Open ZenX settings" onClick={openSettings}>
        <ZenXIcon />
      </button>
    </Tooltip>
  );
}

function findHeaderActions(pageDocument: Document): HTMLElement | null {
  const siteActions =
    pageDocument.querySelector<HTMLElement>('nav > .gap-2') ?? pageDocument.querySelector<HTMLElement>('nav > .gap-5');
  if (siteActions) return siteActions;

  const chat = pageDocument.querySelector<HTMLElement>('#chatroom-messages');
  const chatContent = chat?.parentElement?.parentElement;
  const chatHeader = chatContent?.previousElementSibling;
  return chatHeader instanceof HTMLElement ? chatHeader : null;
}

export function mountSettingsButton(): () => void {
  let mountedRoot: ReturnType<typeof createRoot> | null = null;
  let mountedElement: HTMLElement | null = null;

  const mount = (): void => {
    const actions = findHeaderActions(document);
    if (!actions) return;

    const existingRoot = document.getElementById('zenx-settings-button-root');
    if (existingRoot && existingRoot === mountedElement && actions.contains(existingRoot)) {
      return;
    }

    mountedRoot?.unmount();
    mountedRoot = null;
    existingRoot?.remove();
    mountedElement?.remove();

    const buttonRoot = document.createElement('div');
    buttonRoot.id = 'zenx-settings-button-root';
    actions.prepend(buttonRoot);
    mountedElement = buttonRoot;
    mountedRoot = createRoot(buttonRoot);
    mountedRoot.render(<SettingsButton />);
  };

  mount();
  const observer = new MutationObserver(mount);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    mountedRoot?.unmount();
    mountedElement?.remove();
    document.getElementById('zenx-settings-button-root')?.remove();
  };
}
