import { formatAutoModRules } from '~/common/chat/moderation';
import type { ChatAutoModeration } from '~/types/chat';

interface ChatAutoModProps {
  moderation: ChatAutoModeration;
}

export function ChatAutoMod({ moderation }: ChatAutoModProps): React.JSX.Element {
  const rules = formatAutoModRules(moderation.rules);

  return (
    <span className="zenx-automod">
      <span className="zenx-automod-badge">AI Mod</span>
      <span className="zenx-automod-reasons">
        {rules.length ? rules.map((rule) => <span key={rule}>[{rule}]</span>) : <span>[unknown]</span>}
      </span>
    </span>
  );
}
