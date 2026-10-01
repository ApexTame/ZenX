import { useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useAutosaveEditor } from '~/composables/useAutosaveEditor';
import {
  DefaultBlockedContentSettings,
  getBlockedContentSettings,
  normalizeBlockedContent,
  normalizeBlockedUsername,
  saveBlockedContentSettings,
} from '~/modules/blocked-content/blockedContent';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';

const listLabels = {
  users: {
    title: 'Users',
    description: 'Hide all messages from these usernames in your chat, across every channel.',
    input: 'Username to block',
    placeholder: 'Username',
  },
  emotes: {
    title: 'Emotes',
    description: 'Enter a Kick or 7TV emote name. Messages containing that emote will be hidden.',
    input: 'Emote name to block',
    placeholder: 'Emote name',
  },
  phrases: {
    title: 'Phrases',
    description: 'Hide messages containing this text. Letter case does not matter.',
    input: 'Phrase to block',
    placeholder: 'Word or phrase',
  },
};

function BlockedList({
  kind,
  entries,
  onChange,
}: {
  kind: keyof typeof listLabels;
  entries: string[];
  onChange: (entries: string[]) => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const labels = listLabels[kind];
  const add = (): void => {
    const value = kind === 'users' ? normalizeBlockedUsername(draft) : normalizeBlockedContent(draft);
    if (!value) return;
    if (kind === 'users' && !/^[\p{L}\p{N}_-]+$/u.test(value)) {
      setError('Enter a username, without spaces or a channel link.');
      return;
    }
    if (kind === 'emotes' && /\s/u.test(value)) {
      setError('Enter one emote name, without spaces.');
      return;
    }
    if (entries.some((entry) => entry.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setError('Already in your blocked list.');
      return;
    }
    onChange([...entries, value]);
    setDraft('');
    setError(null);
  };

  return (
    <div className="zenx-blocked-content-list zenx-editor-panel">
      <div className="zenx-editor-panel-heading">
        <div>
          <span className="zenx-editor-panel-title">{labels.title}</span>
          <span className="zenx-editor-panel-description">{labels.description}</span>
        </div>
      </div>
      <div className="zenx-blocked-content-add">
        <input
          aria-label={labels.input}
          placeholder={labels.placeholder}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            add();
          }}
        />
        <button className="zenx-settings-editor-button" disabled={!draft.trim()} onClick={add}>
          Add
        </button>
      </div>
      {error && <span className="zenx-blocked-content-error">{error}</span>}
      <div className="zenx-blocked-content-entries">
        {!entries.length && <span className="zenx-blocked-content-empty">No blocked {kind}.</span>}
        {entries.map((entry) => (
          <div className="zenx-blocked-content-entry" key={entry}>
            <span>{entry}</span>
            <button
              className="zenx-blocked-content-remove"
              aria-label={`Unblock ${entry}`}
              onClick={() => onChange(entries.filter((value) => value !== entry))}
            >
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BlockedContentEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const { value, ready, error, updateValue, finishEditing } = useAutosaveEditor({
    defaultValue: DefaultBlockedContentSettings,
    load: getBlockedContentSettings,
    save: saveBlockedContentSettings,
    onClose,
  });

  return (
    <div className="zenx-blocked-content-editor">
      <div className="zenx-editor-panel-heading">
        <div>
          <span className="zenx-editor-panel-title">Hide matching messages</span>
          <span className="zenx-editor-panel-description">
            Applies to your chat in every channel. Changes save automatically.
          </span>
        </div>
      </div>
      <div className="zenx-blocked-content-editor" inert={!ready}>
        <BlockedList kind="users" entries={value.users} onChange={(users) => updateValue({ ...value, users })} />
        <BlockedList kind="emotes" entries={value.emotes} onChange={(emotes) => updateValue({ ...value, emotes })} />
        <BlockedList
          kind="phrases"
          entries={value.phrases}
          onChange={(phrases) => updateValue({ ...value, phrases })}
        />
      </div>
      {!ready && !error && <span>Loading your settings…</span>}
      {error && <span>{error}</span>}
      <div className="zenx-blocked-content-actions zenx-editor-actions">
        <button className="zenx-settings-editor-button" onClick={finishEditing}>
          Done
        </button>
      </div>
    </div>
  );
}
