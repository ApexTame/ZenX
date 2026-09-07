/* eslint-disable react-refresh/only-export-components */
import { createRoot } from 'react-dom/client';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { UpdateDot } from '~/app/settings/components/UpdateDot';
import { useUpdateNotices } from '~/composables/useUpdateNotices';
import { openSettings } from '~/store/settings';

function SettingsButton(): React.JSX.Element {
  const updates = useUpdateNotices();

  return (
    <Tooltip content="ZenX" placement="bottom">
      <button
        className="zenx-settings-button"
        onClick={openSettings}
        aria-label={updates.hasUnread ? 'Open ZenX settings, new updates available' : 'Open ZenX settings'}
      >
        <ZenXIcon />
        {updates.hasUnread && <UpdateDot />}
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
    if (!actions) {
      mountedRoot?.unmount();
      mountedRoot = null;
      mountedElement?.remove();
      mountedElement = null;
      return;
    }

    const existingRoot = document.getElementById('zenx-settings-button-root');
    if (existingRoot && actions.contains(existingRoot)) {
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
  };
}
