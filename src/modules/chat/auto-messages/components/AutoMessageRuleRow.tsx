import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { autoMessageTriggers } from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';

interface AutoMessageRuleRowProps {
  rule: AutoMessageRule;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: (enabled: boolean) => void;
}

export function AutoMessageRuleRow({
  rule,
  disabled,
  onEdit,
  onDelete,
  onToggle,
}: AutoMessageRuleRowProps): React.JSX.Element {
  const trigger = autoMessageTriggers.find(({ value }) => value === rule.trigger)?.label ?? rule.trigger;
  return (
    <div className="zenx-auto-message-rule" data-enabled={rule.enabled}>
      <div className="zenx-auto-message-rule-details">
        <span className="zenx-auto-message-rule-name">{rule.name || rule.message}</span>
        <span className="zenx-auto-message-hint">
          {rule.channel} · {trigger}
          {rule.trigger === 'interval' ? ` · ${rule.intervalMinutes} min` : ''}
        </span>
        {rule.name ? <span className="zenx-auto-message-rule-preview">{rule.message}</span> : null}
      </div>
      <div className="zenx-auto-message-rule-actions">
        <Toggle
          value={rule.enabled}
          label={`Enable ${rule.name || trigger} in ${rule.channel}`}
          disabled={disabled}
          onChange={onToggle}
        />
        <button className="zenx-settings-editor-button" disabled={disabled} onClick={onEdit}>
          Edit
        </button>
        <button
          className="zenx-auto-message-delete"
          aria-label={`Delete ${rule.name || trigger} in ${rule.channel}`}
          disabled={disabled}
          onClick={onDelete}
        >
          <DeleteIcon aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
