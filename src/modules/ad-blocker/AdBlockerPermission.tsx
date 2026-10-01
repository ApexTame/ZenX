import { ModuleWarning } from '~/app/settings/components/UI/ModuleWarning';
import { useAdBlockerPermission } from '~/modules/ad-blocker/useAdBlockerPermission';

export function AdBlockerPermission(): React.JSX.Element {
  const { warning, pending, allow, cancel } = useAdBlockerPermission();
  return <ModuleWarning warning={warning} pending={pending} onCancel={cancel} onConfirm={() => void allow()} />;
}
