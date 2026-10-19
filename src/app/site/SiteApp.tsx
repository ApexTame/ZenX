import { lazy, Suspense } from 'react';
import { useSite } from '~/app/site/useSite';
import { modules } from '~/modules/moduleRegistry';
import '~/assets/Scss/settings/settings.scss';

const SettingsApp = lazy(() => import('~/app/settings/App'));

export function SiteApp(): React.JSX.Element | null {
  const ready = useSite();
  return ready ? (
    <Suspense fallback={null}>
      <SettingsApp modules={modules} />
    </Suspense>
  ) : null;
}
