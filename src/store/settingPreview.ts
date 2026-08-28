let previewDepth = 0;

export function isSettingPreviewActive(): boolean {
  return previewDepth > 0;
}

export function runSettingPreview(callback: () => void): void {
  previewDepth += 1;
  try {
    callback();
  } finally {
    previewDepth -= 1;
  }
}
