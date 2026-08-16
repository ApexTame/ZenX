import { useEffect, useRef, useState } from 'react';
import {
  DefaultHighlightUsersSettings,
  getHighlightUsersSettings,
  saveHighlightUsersSettings,
} from '~/modules/highlight-users/highlightUsers';
import type { HighlightUsersSettings } from '~/types/highlight';

interface HighlightUsersEditorState {
  settings: HighlightUsersSettings;
  updateSettings: (settings: HighlightUsersSettings) => void;
  finishEditing: () => void;
}

export function useHighlightUsersEditor(onClose: () => void): HighlightUsersEditorState {
  const [settings, setSettings] = useState<HighlightUsersSettings>(DefaultHighlightUsersSettings);
  const latestSettings = useRef(DefaultHighlightUsersSettings);
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    let active = true;
    void getHighlightUsersSettings().then((value) => {
      if (!active || !value) return;
      latestSettings.current = value;
      setSettings(value);
    });
    return (): void => {
      active = false;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      if (dirty.current) void saveHighlightUsersSettings(latestSettings.current);
    };
  }, []);

  const updateSettings = (value: HighlightUsersSettings): void => {
    latestSettings.current = value;
    dirty.current = true;
    setSettings(value);
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      dirty.current = false;
      void saveHighlightUsersSettings(latestSettings.current);
    }, 250);
  };

  const finishEditing = (): void => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    dirty.current = false;
    void saveHighlightUsersSettings(latestSettings.current).then(onClose);
  };

  return { settings, updateSettings, finishEditing };
}
