import { StrictMode } from 'react';
import { mountComponent } from '~/modules/mountComponent';
import '~/assets/Scss/settings/settings.scss';

const root = mountComponent(null);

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
