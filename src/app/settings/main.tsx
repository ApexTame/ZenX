import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '~/assets/Scss/settings/settings.scss';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Settings root element was not found.');
}

const root = createRoot(rootElement);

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

void renderSettings();
