import { useState } from 'react';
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

function CustomHiddenRuleRow({
  rule,
  save,
}: {
  rule: CustomHiddenRule;
  save: (write: Promise<void>) => void;
}): React.JSX.Element {
  const reactId = formatReactIdentifier(rule);
  const commitRename = (event: FocusEvent<HTMLInputElement>): void => {
    const trimmed = event.currentTarget.value.trim();
    if (!trimmed) {
      event.currentTarget.value = rule.label;
      return;
    }
    if (trimmed !== rule.label) save(renameCustomHiddenRule(rule.id, trimmed));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') event.currentTarget.blur();
    else if (event.key === 'Escape') {
      event.currentTarget.value = rule.label;
      event.currentTarget.blur();
    }
  };

  return (
    <div className="zenx-hidden-row" data-enabled={rule.enabled}>
      <div className="zenx-hidden-details">
        <input
          key={rule.label}
          className="zenx-hidden-name"
          defaultValue={rule.label}
          aria-label={`Label for ${rule.label}`}
          maxLength={CustomHide.labelLimit}
          spellCheck={false}
          onBlur={commitRename}
          onKeyDown={handleKeyDown}
        />
        <div className="zenx-hidden-meta">
          <span className="zenx-hidden-tag">{rule.tag}</span>
          <code className="zenx-hidden-id" title={reactId}>
            {reactId}
          </code>
        </div>
      </div>

      <div className="zenx-hidden-actions">
        <Toggle
          value={rule.enabled}
          label={`Hide ${rule.label}`}
          disabled={false}
          onChange={(enabled) => save(toggleCustomHiddenRule(rule.id, enabled))}
        />
        <button
          type="button"
          className="zenx-hidden-delete"
          aria-label={`Remove ${rule.label}`}
          title="Remove hidden element"
          onClick={() => save(removeCustomHiddenRule(rule.id))}
        >
          <DeleteIcon aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function CustomHideElementsEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const rules = parseCustomHiddenRules(useModuleSetting(CustomHide.data));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);

  const save = (write: Promise<void>): void => {
    setError(null);
    setPending((count) => count + 1);
    write
      .catch(() => setError('Could not save hidden elements. Try again.'))
      .finally(() => setPending((count) => count - 1));
  };

  return (
    <EditorPanel
      title="Hidden elements"
      description="Rename, temporarily unhide, or remove your custom hidden elements."
      error={error}
      doneDisabled={pending > 0}
      onDone={onClose}
    >
      <div className="zenx-hidden-list">
        {rules.map((rule) => (
          <CustomHiddenRuleRow key={rule.id} rule={rule} save={save} />
        ))}
        {!rules.length ? (
          <span className="zenx-hidden-empty">
            No custom hidden elements yet. Use Pick element in Layout settings to hide an element on Kick.
          </span>
        ) : null}
      </div>
    </EditorPanel>
  );
}
