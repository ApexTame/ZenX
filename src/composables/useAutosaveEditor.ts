import { useEffect, useRef, useState } from 'react';

interface AutosaveEditorOptions<Value> {
  defaultValue: Value;
  load: () => Promise<Value | null>;
  save: (value: Value) => Promise<void>;
  onClose: () => void;
}

interface AutosaveEditorState<Value> {
  value: Value;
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
  const latestValue = useRef(defaultValue);
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    let active = true;
    void load().then((storedValue) => {
      if (!active || storedValue === null) return;
      latestValue.current = storedValue;
      setValue(storedValue);
    });
    return (): void => {
      active = false;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      if (dirty.current) void save(latestValue.current);
    };
  }, [load, save]);

  const updateValue = (nextValue: Value): void => {
    latestValue.current = nextValue;
    dirty.current = true;
    setValue(nextValue);
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      dirty.current = false;
      void save(latestValue.current);
    }, 250);
  };

  const finishEditing = (): void => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    dirty.current = false;
    void save(latestValue.current).then(onClose);
  };

  return { value, updateValue, finishEditing };
}
