import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import EyeSlashIcon from '~/assets/Icons/ControlIcons/EyeSlashIcon';
import type { CustomHiddenCandidate } from '~/modules/layout/hide-elements/custom/customHiddenElements';

interface ElementPickerOverlayProps {
  candidate: CustomHiddenCandidate | null;
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'> | null;
  locked: boolean;
  dockTop: boolean;
  canStepParent: boolean;
  canStepChild: boolean;
  onStepParent: () => void;
  onStepChild: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ElementPickerOverlay({
  candidate,
  rect,
  locked,
  dockTop,
  canStepParent,
  canStepChild,
  onStepParent,
  onStepChild,
  onConfirm,
  onCancel,
}: ElementPickerOverlayProps): React.JSX.Element {
  return (
    <div className="zenx-picker" data-dock={dockTop ? 'top' : 'bottom'} data-locked={locked || undefined}>
      {rect ? (
        <div
          className="zenx-picker-box"
          data-locked={locked || undefined}
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        />
      ) : null}

      <div className="zenx-picker-hud" role="dialog" aria-label="Pick an element to hide">
        <div className="zenx-picker-info">
          {candidate ? (
            <>
              <div className="zenx-picker-header">
                <span className="zenx-picker-label">{candidate.rule.label}</span>
                <span className="zenx-picker-tag">{candidate.rule.tag}</span>
                <span className="zenx-picker-matches">
                  {candidate.matchCount === 1 ? '1 match' : `${candidate.matchCount} matches`}
                </span>
              </div>
              <code className="zenx-picker-id">{candidate.reactId}</code>
            </>
          ) : (
            <>
              <span className="zenx-picker-label">Click a Kick element to select it</span>
              <span className="zenx-picker-hint">
                Click to select · Double-click to hide · Scroll or ↑/↓ to adjust · Esc to cancel
              </span>
            </>
          )}
        </div>

        <div className="zenx-picker-actions">
          <button
            type="button"
            className="zenx-picker-button"
            title="Select parent element (Scroll Up / ↑)"
            disabled={!canStepParent}
            onClick={onStepParent}
          >
            <ChevronDownIcon aria-hidden="true" className="zenx-picker-up" />
            <span>Parent</span>
          </button>
          <button
            type="button"
            className="zenx-picker-button"
            title="Select child element (Scroll Down / ↓)"
            disabled={!canStepChild}
            onClick={onStepChild}
          >
            <ChevronDownIcon aria-hidden="true" />
            <span>Child</span>
          </button>
          <button
            type="button"
            className="zenx-picker-button"
            data-primary=""
            disabled={!candidate}
            onClick={onConfirm}
          >
            <EyeSlashIcon aria-hidden="true" />
            <span>Hide</span>
          </button>
          <button type="button" className="zenx-picker-button" title="Cancel (Esc)" onClick={onCancel}>
            <CloseIcon aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
