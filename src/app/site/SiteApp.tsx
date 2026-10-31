import { lazy, Suspense, useSyncExternalStore } from 'react';
import { useSite } from '~/app/site/useSite';
import { modules } from '~/modules/moduleRegistry';
import { hasOpenedSettings, subscribeSettings } from '~/store/settings';
import '~/assets/Scss/settings/settings.scss';

const SettingsApp = lazy(() => import('~/app/settings/App'));

export function SiteApp(): React.JSX.Element | null {
  const ready = useSite();
  const settingsRequested = useSyncExternalStore(subscribeSettings, hasOpenedSettings, hasOpenedSettings);
  return ready && settingsRequested ? (
    <Suspense fallback={null}>
      <SettingsApp modules={modules} />
    </Suspense>
  ) : null;
}
