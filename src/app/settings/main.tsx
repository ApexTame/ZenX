import { StrictMode } from 'react';
import { mountComponent } from '~/modules/mountComponent';
import { AdBlockerSettingId } from '~/modules/ad-blocker/adBlockerConfig';
import '~/assets/Scss/settings/settings.scss';

const root = mountComponent(null);

async function renderSettings(): Promise<void> {
  if (new URLSearchParams(window.location.search).get('permission') === AdBlockerSettingId) {
    document.documentElement.classList.add('zenx-permission-page-root');
    document.title = 'ZenX AdBlocker Permission';
    const { AdBlockerPermission } = await import('~/modules/ad-blocker/components/AdBlockerPermission');
    root.render(<AdBlockerPermission />);
    return;
  }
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
