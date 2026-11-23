import { useToggleSetting } from '~/composables/useModuleSetting';
import type { ChatAutoModeration } from '~/types/chat';

interface InlineAutoModProps {
  moderation: ChatAutoModeration;
  canModerate?: boolean;
}

function formatRule(rule: string): string {
  return rule.trim().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
}

export function InlineAutoMod({ moderation, canModerate = false }: InlineAutoModProps): React.JSX.Element | null {
  const enabled = useToggleSetting(canModerate ? undefined : 'inline-auto-mod');
  if (!canModerate && !enabled) return null;

  const rules = [...new Set(moderation.rules.map(formatRule).filter(Boolean))];

  return (
    <span className="zenx-auto-mod">
      <span className="zenx-auto-mod-badge">AI Mod</span>
      <span className="zenx-auto-mod-reasons">
        {rules.length ? rules.map((rule) => <span key={rule}>[{rule}]</span>) : <span>[unknown]</span>}
      </span>
    </span>
  );
}
