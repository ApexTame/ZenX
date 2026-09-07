export const dragToModerateMaximum = 300;

export function getTrackpadDragDelta(deltaX: number, deltaY: number): number {
  if (deltaX === 0 && deltaY === 0) return 0;
  return Math.abs(deltaX) >= Math.abs(deltaY) && deltaX !== 0 ? -deltaX : deltaY;
}

export type DragToModerateAction =
  | { kind: 'none'; label: '' }
  | { kind: 'delete'; label: 'Delete' }
  | { kind: 'timeout'; label: string; minutes: number }
  | { kind: 'ban'; label: 'Ban' }
  | { kind: 'unban'; label: 'Unban' };

export const dragToModerateOptions: DragToModerateAction[] = [
  { kind: 'delete', label: 'Delete' },
  { kind: 'timeout', label: '1m', minutes: 1 },
  { kind: 'timeout', label: '5m', minutes: 5 },
  { kind: 'timeout', label: '10m', minutes: 10 },
  { kind: 'timeout', label: '1h', minutes: 60 },
  { kind: 'timeout', label: '12h', minutes: 720 },
  { kind: 'timeout', label: '24h', minutes: 1_440 },
  { kind: 'ban', label: 'Ban' },
];

const dragDeadzone = 8;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function getDragToModerateOptions(banned: boolean): DragToModerateAction[] {
  if (!banned) return dragToModerateOptions;
  return dragToModerateOptions.map((option) => (option.kind === 'ban' ? { kind: 'unban', label: 'Unban' } : option));
}

export function getDragToModerateAction(position: number, banned = false): DragToModerateAction {
  const distance = clamp(position, 0, dragToModerateMaximum);
  if (distance < dragDeadzone) return { kind: 'none', label: '' };

  const options = getDragToModerateOptions(banned);
  const optionWidth = dragToModerateMaximum / options.length;
  const optionIndex = Math.min(options.length - 1, Math.floor(distance / optionWidth));
  return options[optionIndex] ?? { kind: 'none', label: '' };
}
