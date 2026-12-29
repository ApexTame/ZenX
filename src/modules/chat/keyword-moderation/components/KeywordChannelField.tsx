import { useId, useState } from 'react';
import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import { ChannelPicker } from '~/UI/channel-picker/ChannelPicker';
import type { KeywordModerationRule, KeywordRuleScope } from '~/types/moderation';
import { getRuleChannels, normalizeRuleChannel, supportsCrossChannelAction } from '../rules';

const ScopeOptions: SelectOption<KeywordRuleScope>[] = [
  { label: 'Selected channels', value: 'channel', description: 'Run only in the channels listed below.' },
  {
    label: 'All moderated channels',
    value: 'shared',
    description: 'Run in any channel where you have moderator access.',
  },
];

interface KeywordChannelFieldProps {
  rule: KeywordModerationRule;
  disabled: boolean;
  onChange: (changes: Partial<KeywordModerationRule>) => void;
}

export function KeywordChannelField({ rule, disabled, onChange }: KeywordChannelFieldProps): React.JSX.Element {
  const [channelInput, setChannelInput] = useState('');
  const inputId = useId();
  const channels = getRuleChannels(rule);
  const candidate = normalizeRuleChannel(channelInput);
  const invalid = Boolean(channelInput.trim()) && !candidate;
  const canAdd = Boolean(candidate) && !channels.includes(candidate);

  const addChannel = (slug = candidate): void => {
    const clean = normalizeRuleChannel(slug);
    if (!clean || channels.includes(clean)) return;
    onChange({ channelSlug: [...channels, clean].join(', ') });
    setChannelInput('');
  };

  const removeChannel = (slug: string): void => {
    onChange({ channelSlug: channels.filter((item) => item !== slug).join(', ') });
  };

  return (
    <div className="zenx-keywords-channels">
      <label>
        <span>Applies to</span>
        <SelectBox
          ariaLabel="Rule scope"
          value={rule.scope}
          options={ScopeOptions}
          onChange={(scope) => onChange({ scope })}
        />
      </label>
      {rule.scope === 'channel' ? (
        <div className="zenx-keywords-channel-picker">
          <div className="zenx-keywords-channel-add">
            <div className="zenx-keywords-channel-field">
              <label htmlFor={inputId}>Channels</label>
              <ChannelPicker
                id={inputId}
                label="Add Kick channel"
                value={channelInput}
                query={candidate}
                excluded={channels}
                placeholder="Add channel name or URL"
                disabled={disabled}
                invalid={invalid}
                describedBy={invalid ? `${inputId}-error` : undefined}
                onChange={setChannelInput}
                onSelect={(channel) => addChannel(channel.slug)}
              />
            </div>
            <button
              type="button"
              className="zenx-editor-button"
              disabled={disabled || !canAdd}
              onClick={() => addChannel()}
            >
              <AddIcon aria-hidden="true" /> Add
            </button>
          </div>
          {invalid && (
            <div id={`${inputId}-error`} className="zenx-keywords-error" role="status">
              Enter a Kick URL or a channel name with 2–40 letters, numbers, hyphens, or underscores.
            </div>
          )}
          {channels.length > 0 && (
            <div className="zenx-keywords-chips">
              {channels.map((slug) => (
                <span key={slug} className="zenx-keywords-chip">
                  <span>{slug}</span>
                  <button
                    type="button"
                    className="zenx-keywords-chip-remove"
                    aria-label={`Remove ${slug}`}
                    onClick={() => removeChannel(slug)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <span className="zenx-keywords-hint">
          {supportsCrossChannelAction(rule.action)
            ? 'Acts in the current channel even if it is not saved. After success, ZenX also checks saved Moderated Channels and skips any where it cannot verify access or protected roles.'
            : 'Applies in every channel where you have moderator access.'}
        </span>
      )}
    </div>
  );
}
