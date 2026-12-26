import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { requireStoredSettings } from '~/db/moduleSettings';
import { log } from '~/lib/logger';

interface AutosaveEditorOptions<Value> {
  defaultValue: Value;
  load: () => Promise<Value | null>;
  save: (value: Value) => Promise<void>;
  onClose: () => void;
}

interface AutosaveEditorState<Value> {
  value: Value;
  ready: boolean;
  error: string | null;
  updateValue: (value: Value) => void;
  finishEditing: () => void;
}

export function useAutosaveEditor<Value>({
  defaultValue,
  load,
  save,
  onClose,
}: AutosaveEditorOptions<Value>): AutosaveEditorState<Value> {
  const [value, setValue] = useState(defaultValue);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actions = useRef<Pick<AutosaveEditorState<Value>, 'updateValue' | 'finishEditing'> | null>(null);
  const closeEditor = useEffectEvent(onClose);

  useEffect(() => {
    let active = true;
    let loaded = false;
    let latestValue = defaultValue;
    let revision = 0;
    let savedRevision = 0;
    let saveTimer: number | null = null;
    let saves = Promise.resolve(true);
    let finishing = false;

    const hydrate = async (): Promise<boolean> => {
      try {
        await requireStoredSettings();
        if (!active) return false;
        const storedValue = await load();
        if (!active) return false;
        if (revision === 0 && storedValue !== null) {
          latestValue = storedValue;
          setValue(storedValue);
        }
        loaded = true;
        setReady(true);
        setError(null);
        return true;
      } catch (cause: unknown) {
        log.warn('Could not load editor settings.', cause);
        if (active) setError('Could not load your settings. Click Done to retry.');
        return false;
      }
    };
    let loading = hydrate();

    const clearSaveTimer = (): void => {
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      saveTimer = null;
    };
    const flush = (): Promise<boolean> => {
      clearSaveTimer();
      saves = saves.then(async (): Promise<boolean> => {
        if (!(await loading)) return false;
        try {
          while (savedRevision < revision) {
            const savingRevision = revision;
            await save(latestValue);
            savedRevision = savingRevision;
          }
          if (active) setError(null);
          return true;
        } catch (cause: unknown) {
          log.warn('Could not save editor settings.', cause);
          if (active) setError('Your changes could not be saved. Click Done to retry.');
          return false;
        }
      });
      return saves;
    };

    actions.current = {
      updateValue: (nextValue): void => {
        if (!loaded) return;
        latestValue = nextValue;
        revision += 1;
        setValue(nextValue);
        clearSaveTimer();
        saveTimer = window.setTimeout(() => flush(), 250);
      },
      finishEditing: (): void => {
        if (finishing) return;
        finishing = true;
        (async (): Promise<void> => {
          if (!loaded && !(await loading)) loading = hydrate();
          if ((await flush()) && active) closeEditor();
          finishing = false;
        })();
      },
    };

    return (): void => {
      active = false;
      actions.current = null;
      clearSaveTimer();
      if (loaded && savedRevision < revision) flush();
    };
  }, [defaultValue, load, save]);

  return {
    value,
    ready,
    error,
    updateValue: (nextValue) => actions.current?.updateValue(nextValue),
    finishEditing: () => actions.current?.finishEditing(),
  };
}
