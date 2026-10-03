import { ColorField } from '~/app/settings/components/inputs/color-picker/ColorField';
import { ColorHue } from '~/app/settings/components/inputs/color-picker/ColorHue';
import { hsvToHex, normalizeHexColor } from '~/common/color';
import type { HsvColor } from '~/common/color';
import { useCallback } from 'react';

interface ColorPopoverProps {
  pickerId: string;
  label: string;
  color: HsvColor;
  currentHex: string;
  hexDraft: string;
  onColorChange: (color: HsvColor) => void;
  onHexChange: (value: string) => void;
  onCommit: () => void;
}

function sanitizeHexDraft(value: string): string {
  return `#${value
    .replace(/^#/, '')
    .replace(/[^\da-f]/gi, '')
    .slice(0, 8)
    .toUpperCase()}`;
}

export function ColorPopover({
  pickerId,
  label,
  color,
  currentHex,
  hexDraft,
  onColorChange,
  onHexChange,
  onCommit,
}: ColorPopoverProps): React.JSX.Element {
  const focusInput = useCallback((input: HTMLInputElement | null): void => {
    input?.focus();
    input?.select();
  }, []);
  const hueColor = hsvToHex({ hue: color.hue, saturation: 100, value: 100 });
  const validDraft = normalizeHexColor(hexDraft);

  return (
    <>
      <div className="zenx-color-picker-header">
        <span
          className="zenx-color-picker-current"
          style={{ backgroundColor: validDraft ?? currentHex }}
          aria-hidden="true"
        />
        <label className="zenx-color-picker-value" htmlFor={`${pickerId}-hex`}>
          <span>Hex color</span>
          <span className={`zenx-color-picker-value-input${validDraft ? '' : ' invalid'}`}>
            <span aria-hidden="true">#</span>
            <input
              ref={focusInput}
              id={`${pickerId}-hex`}
              value={hexDraft.replace(/^#/, '')}
              aria-label={`${label} hex color`}
              maxLength={9}
              spellCheck={false}
              onChange={(event) => onHexChange(sanitizeHexDraft(event.target.value))}
              onBlur={() => {
                if (!validDraft) onHexChange(currentHex);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                onCommit();
                event.currentTarget.select();
              }}
            />
          </span>
        </label>
      </div>

      <ColorField color={color} hueColor={hueColor} onChange={onColorChange} onCommit={onCommit} />
      <ColorHue hue={color.hue} onChange={(hue) => onColorChange({ ...color, hue })} onCommit={onCommit} />
    </>
  );
}
