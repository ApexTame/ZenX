import { database } from '~/db/idb';
import type { VodProgressRecord } from '~/types/playback';

// A failed or pending write, including a deletion, supersedes an older row in this tab.
const unsaved = new Map<string, { progress: VodProgressRecord | null; updatedAt: number }>();

export async function getVodProgress(videoId: string): Promise<VodProgressRecord | null> {
  try {
    const stored = await database.vodProgress.get(videoId);
    const local = unsaved.get(videoId);
    if (local && (!stored || stored.updatedAt <= local.updatedAt)) return local.progress;
    return stored ?? null;
  } catch {
    return unsaved.get(videoId)?.progress ?? null;
  }
}

export async function getVodProgressEntries(updatedAfter: number): Promise<VodProgressRecord[]> {
  let entries: VodProgressRecord[];
  try {
    entries = await database.vodProgress.where('updatedAt').aboveOrEqual(updatedAfter).toArray();
  } catch {
    entries = [];
  }
  if (!unsaved.size) return entries;
  const merged = new Map(entries.map((entry) => [entry.videoId, entry]));
  for (const [videoId, local] of unsaved) {
    if (local.updatedAt < updatedAfter || (merged.get(videoId)?.updatedAt ?? 0) > local.updatedAt) continue;
    if (local.progress) merged.set(videoId, local.progress);
    else merged.delete(videoId);
  }
  return [...merged.values()];
}

export async function deleteVodProgressBefore(updatedBefore: number): Promise<void> {
  for (const [videoId, local] of unsaved) {
    if (local.updatedAt < updatedBefore) unsaved.delete(videoId);
  }
  try {
    await database.vodProgress.where('updatedAt').below(updatedBefore).delete();
  } catch {
    // Cleanup can retry on the next page load.
  }
}

async function writeVodProgress(videoId: string, progress: VodProgressRecord | null): Promise<void> {
  const local = { progress, updatedAt: progress?.updatedAt ?? Date.now() };
  unsaved.set(videoId, local);
  try {
    if (progress) await database.vodProgress.put(progress);
    else await database.vodProgress.delete(videoId);
    if (unsaved.get(videoId) === local) unsaved.delete(videoId);
  } catch {
    // Resume remains available for the current page.
  }
}

export function saveVodProgress(progress: VodProgressRecord): Promise<void> {
  return writeVodProgress(progress.videoId, progress);
}

export function deleteVodProgress(videoId: string): Promise<void> {
  return writeVodProgress(videoId, null);
}
