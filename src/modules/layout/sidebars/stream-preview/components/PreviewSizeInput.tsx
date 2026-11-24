import type { FocusEvent, KeyboardEvent } from 'react';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import {
  clampPreviewDimension,
  DefaultPreviewSize,
  formatSidebarPreviewSize,
  MaxPreviewSize,
  MinPreviewSize,
  parseSidebarPreviewSize,
} from '~/modules/layout/sidebars/stream-preview/previewConfig';
import type { SidebarPreviewSize } from '~/modules/layout/sidebars/stream-preview/previewConfig';

interface DimensionInputProps {
  axis: keyof SidebarPreviewSize;
  value: number;
  label: string;
  disabled: boolean;
  onCommit: (axis: keyof SidebarPreviewSize, value: number) => void;
}

function DimensionInput({ axis, value, label, disabled, onCommit }: DimensionInputProps): React.JSX.Element {
  const handleBlur = ({ currentTarget: input }: FocusEvent<HTMLInputElement>): void => {
    const digits = input.value.replace(/\D+/gu, '');
    const next = digits ? clampPreviewDimension(axis, Number(digits)) : value;
    input.value = String(next);
    onCommit(axis, next);
  };

  const handleKeyDown = ({ key, currentTarget: input }: KeyboardEvent<HTMLInputElement>): void => {
    if (key === 'Escape') input.value = String(value);
    if (key === 'Enter' || key === 'Escape') input.blur();
  };

  return (
    <>
      <span className="zenx-sidebar-preview-size-axis" aria-hidden="true">
        {axis === 'width' ? 'W' : 'H'}
      </span>
      <input
        key={value}
        defaultValue={String(value)}
        aria-label={`${label} ${axis} in pixels`}
        title={`${axis === 'width' ? 'Width' : 'Height'} (${MinPreviewSize[axis]}–${MaxPreviewSize[axis]} px)`}
        inputMode="numeric"
        placeholder={String(DefaultPreviewSize[axis])}
        disabled={disabled}
        spellCheck={false}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
    </>
  );
}

export function PreviewSizeInput({ value, label, disabled, onChange }: ModuleTextInputProps): React.JSX.Element {
  const size = parseSidebarPreviewSize(value);
  const commit = (axis: keyof SidebarPreviewSize, dimension: number): void => {
    const formatted = formatSidebarPreviewSize({ ...size, [axis]: dimension });
    if (formatted !== value) void onChange(formatted);
  };

  return (
    <div className="zenx-sidebar-preview-size" role="group" aria-label={label} data-disabled={disabled || undefined}>
      <DimensionInput axis="width" value={size.width} label={label} disabled={disabled} onCommit={commit} />
      <span className="zenx-sidebar-preview-size-sep" aria-hidden="true">
        ×
      </span>
      <DimensionInput axis="height" value={size.height} label={label} disabled={disabled} onCommit={commit} />
      <span className="zenx-sidebar-preview-size-unit" aria-hidden="true">
        px
      </span>
    </div>
  );
}
