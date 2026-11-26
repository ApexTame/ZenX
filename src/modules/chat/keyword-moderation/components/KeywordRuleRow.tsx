import Toggle from '~/app/settings/components/inputs/Toggle';
import type { KeywordModerationRule } from '~/types/moderation';
import { formatActionLabel, formatMatchModeLabel, getRuleChannels, getRuleProtectRoles } from '../rules';

interface KeywordRuleRowProps {
  rule: KeywordModerationRule;
  busy: boolean;
  onEdit: () => void;
  onToggle: (enabled: boolean) => void;
}

export function KeywordRuleRow({ rule, busy, onEdit, onToggle }: KeywordRuleRowProps): React.JSX.Element {
  const title = rule.note.trim() || rule.phrase;
  const channels = getRuleChannels(rule);
  const scopeLabel = rule.scope === 'shared' ? 'All moderated channels' : channels.join(', ');
  const protect = getRuleProtectRoles(rule);
  const protectLabel = protect === 'subs' ? 'Skips VIPs & Subs' : protect === 'vips' ? 'Skips VIPs' : null;

  return (
    <div className="zenx-keywords-item" data-disabled={!rule.enabled || undefined}>
      <button type="button" className="zenx-keywords-item-main" onClick={onEdit} aria-label={`Edit ${title}`}>
        <span className="zenx-keywords-item-head">
          <span className="zenx-editor-row-title">{title}</span>
          <span className="zenx-keywords-pill">{formatMatchModeLabel(rule.matchMode)}</span>
          <span className="zenx-keywords-pill" data-action={rule.action}>
            {formatActionLabel(rule)}
          </span>
        </span>
        <span className="zenx-keywords-item-meta">
          {rule.note.trim() && <span className="zenx-keywords-item-pattern">{rule.phrase}</span>}
          <span>{scopeLabel}</span>
          {protectLabel && <span>{protectLabel}</span>}
        </span>
      </button>
      <div className="zenx-keywords-item-toggle">
        <Toggle value={rule.enabled} label={`Toggle ${title}`} disabled={busy} onChange={onToggle} />
      </div>
    </div>
  );
}
