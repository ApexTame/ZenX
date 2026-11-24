export const DefaultPreviewSize = { width: 304, height: 214 } as const;
export const MinPreviewSize = { width: 180, height: 120 } as const;
export const MaxPreviewSize = { width: 800, height: 600 } as const;

const DefaultDelaySeconds = 0.25;
const MaxDelaySeconds = 5;

export interface SidebarPreviewSize {
  width: number;
  height: number;
}

export interface SidebarPreviewPosition {
  left: number;
  top: number;
}

export interface SidebarPreviewConfig {
  audioEnabled: boolean;
  delaySeconds: number;
  size: SidebarPreviewSize;
}

const listeners = new Set<() => void>();
let config: SidebarPreviewConfig = {
  audioEnabled: false,
  delaySeconds: DefaultDelaySeconds,
  size: { ...DefaultPreviewSize },
};

export function clampPreviewDimension(axis: keyof SidebarPreviewSize, value: number): number {
  return Number.isFinite(value)
    ? Math.min(MaxPreviewSize[axis], Math.max(MinPreviewSize[axis], Math.round(value)))
    : DefaultPreviewSize[axis];
}

export function parseSidebarPreviewSize(value: unknown): SidebarPreviewSize {
  const match = typeof value === 'string' ? /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/iu.exec(value) : null;
  if (!match) return { ...DefaultPreviewSize };
  return {
    width: clampPreviewDimension('width', Number(match[1])),
    height: clampPreviewDimension('height', Number(match[2])),
  };
}

export function formatSidebarPreviewSize(size: SidebarPreviewSize): string {
  return `${clampPreviewDimension('width', size.width)}x${clampPreviewDimension('height', size.height)}`;
}

export function getSidebarPreviewConfig(): SidebarPreviewConfig {
  return config;
}

export function subscribePreviewConfig(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function updateSidebarPreviewConfig(update: { audioEnabled?: boolean; delay?: number; size?: string }): void {
  const next: SidebarPreviewConfig = {
    audioEnabled: update.audioEnabled ?? config.audioEnabled,
    delaySeconds:
      update.delay !== undefined
        ? Number.isFinite(update.delay)
          ? Math.min(MaxDelaySeconds, Math.max(0, update.delay))
          : DefaultDelaySeconds
        : config.delaySeconds,
    size: update.size !== undefined ? parseSidebarPreviewSize(update.size) : config.size,
  };
  const visualChanged =
    next.audioEnabled !== config.audioEnabled ||
    next.size.width !== config.size.width ||
    next.size.height !== config.size.height;
  config = next;
  if (visualChanged) listeners.forEach((notify) => notify());
}
