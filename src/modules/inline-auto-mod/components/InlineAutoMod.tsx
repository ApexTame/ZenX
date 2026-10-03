import type { ChatAutoModeration } from '~/types/chat';

interface InlineAutoModProps {
  moderation: ChatAutoModeration;
}

function formatRule(rule: string): string {
  return rule.trim().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
}

export function InlineAutoMod({ moderation }: InlineAutoModProps): React.JSX.Element {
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
