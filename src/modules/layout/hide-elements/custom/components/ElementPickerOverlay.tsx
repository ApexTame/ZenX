import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import EyeSlashIcon from '~/assets/Icons/ControlIcons/EyeSlashIcon';
import type { CustomHiddenCandidate } from '~/modules/layout/hide-elements/custom/customHiddenElements';

interface ElementPickerOverlayProps {
  candidate: CustomHiddenCandidate | null;
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'> | null;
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
  dockTop,
  canStepParent,
  canStepChild,
  onStepParent,
  onStepChild,
  onConfirm,
  onCancel,
}: ElementPickerOverlayProps): React.JSX.Element {
  return (
    <div className="zenx-element-picker" data-dock={dockTop ? 'top' : 'bottom'}>
      {rect ? (
        <div
          className="zenx-element-picker-box"
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        />
      ) : null}

      <div className="zenx-element-picker-hud" role="dialog" aria-label="Pick an element to hide">
        <div className="zenx-element-picker-info">
          {candidate ? (
            <>
              <div className="zenx-element-picker-title-row">
                <span className="zenx-element-picker-label">{candidate.rule.label}</span>
                <span className="zenx-element-picker-tag">{candidate.rule.tag}</span>
                <span className="zenx-element-picker-matches">
                  {candidate.matchCount === 1 ? '1 match' : `${candidate.matchCount} matches`}
                </span>
              </div>
              <code className="zenx-element-picker-id">{candidate.reactId}</code>
            </>
          ) : (
            <>
              <span className="zenx-element-picker-label">Hover over a Kick element to hide</span>
              <span className="zenx-element-picker-hint">Click to hide · Scroll or ↑/↓ to adjust · Esc to cancel</span>
            </>
          )}
        </div>

        <div className="zenx-element-picker-actions">
          <button
            type="button"
            className="zenx-element-picker-button"
            title="Select parent element (Scroll Up / ↑)"
            disabled={!canStepParent}
            onClick={onStepParent}
          >
            <ChevronDownIcon aria-hidden="true" className="zenx-element-picker-up" />
            <span>Parent</span>
          </button>
          <button
            type="button"
            className="zenx-element-picker-button"
            title="Select child element (Scroll Down / ↓)"
            disabled={!canStepChild}
            onClick={onStepChild}
          >
            <ChevronDownIcon aria-hidden="true" />
            <span>Child</span>
          </button>
          <button
            type="button"
            className="zenx-element-picker-button"
            data-primary=""
            disabled={!candidate}
            onClick={onConfirm}
          >
            <EyeSlashIcon aria-hidden="true" />
            <span>Hide</span>
          </button>
          <button type="button" className="zenx-element-picker-button" title="Cancel (Esc)" onClick={onCancel}>
            <CloseIcon aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
