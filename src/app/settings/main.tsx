import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '~/assets/Scss/settings/settings.scss';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Settings root element was not found.');
}

const permission = new URLSearchParams(window.location.search).get('permission');
const root = createRoot(rootElement);

async function renderPermission(): Promise<void> {
  const { AdBlockerPermission } = await import('~/modules/ad-blocker/AdBlockerPermission');
  root.render(<AdBlockerPermission />);
}

async function renderSettings(): Promise<void> {
  const [{ default: App }, { openSettings }] = await Promise.all([
    import('~/app/settings/App'),
    import('~/store/settings'),
  ]);

  openSettings();
  root.render(
    <StrictMode>
      <App modules={{}} />
    </StrictMode>,
  );
}

if (permission === 'ad-blocker') {
  document.title = 'ZenX AdBlocker Permission';
  document.documentElement.classList.add('zenx-permission-page-root');
  void renderPermission();
} else {
  void renderSettings();
}
