import type { FocusEvent, KeyboardEvent } from 'react';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import Toggle from '~/app/settings/components/inputs/Toggle';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  CustomHide,
  formatReactIdentifier,
  parseCustomHiddenRules,
  removeCustomHiddenRule,
  renameCustomHiddenRule,
  toggleCustomHiddenRule,
} from '~/modules/layout/hide-elements/custom/customHiddenElements';
import type { CustomHiddenRule } from '~/modules/layout/hide-elements/custom/customHiddenElements';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { EditorPanel } from '~/UI/EditorPanel';

function CustomHiddenRuleRow({ rule }: { rule: CustomHiddenRule }): React.JSX.Element {
  const reactId = formatReactIdentifier(rule);
  const commitRename = (event: FocusEvent<HTMLInputElement>): void => {
    const trimmed = event.currentTarget.value.trim();
    if (!trimmed) {
      event.currentTarget.value = rule.label;
      return;
    }
    if (trimmed !== rule.label) renameCustomHiddenRule(rule.id, trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') event.currentTarget.blur();
    else if (event.key === 'Escape') {
      event.currentTarget.value = rule.label;
      event.currentTarget.blur();
    }
  };

  return (
    <div className="zenx-custom-hide-row" data-enabled={rule.enabled}>
      <div className="zenx-custom-hide-details">
        <input
          key={rule.label}
          className="zenx-custom-hide-name"
          defaultValue={rule.label}
          aria-label={`Label for ${rule.label}`}
          maxLength={CustomHide.labelLimit}
          spellCheck={false}
          onBlur={commitRename}
          onKeyDown={handleKeyDown}
        />
        <div className="zenx-custom-hide-meta">
          <span className="zenx-custom-hide-tag">{rule.tag}</span>
          <code className="zenx-custom-hide-id" title={reactId}>
            {reactId}
          </code>
        </div>
      </div>

      <div className="zenx-custom-hide-row-actions">
        <Toggle
          value={rule.enabled}
          label={`Hide ${rule.label}`}
          disabled={false}
          onChange={(enabled) => toggleCustomHiddenRule(rule.id, enabled)}
        />
        <button
          type="button"
          className="zenx-custom-hide-delete"
          aria-label={`Remove ${rule.label}`}
          title="Remove hidden element"
          onClick={() => removeCustomHiddenRule(rule.id)}
        >
          <DeleteIcon aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function CustomHideElementsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const rules = parseCustomHiddenRules(useModuleSetting(CustomHide.data));

  return (
    <EditorPanel
      title="Hidden elements"
      description="Rename, temporarily unhide, or remove your custom hidden elements."
      onDone={onClose}
    >
      <div className="zenx-custom-hide-list">
        {rules.map((rule) => (
          <CustomHiddenRuleRow key={rule.id} rule={rule} />
        ))}
        {!rules.length ? (
          <span className="zenx-custom-hide-empty">
            No custom hidden elements yet. Use Pick element in Layout settings to hide an element on Kick.
          </span>
        ) : null}
      </div>
    </EditorPanel>
  );
}
