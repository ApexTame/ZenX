import { database } from '~/db/idb';
import type { VodProgressRecord } from '~/types/playback';

export async function getVodProgress(videoId: string): Promise<VodProgressRecord | null> {
  try {
    return (await database.vodProgress.get(videoId)) ?? null;
  } catch {
    return null;
  }
}

export async function getVodProgressEntries(updatedAfter: number): Promise<VodProgressRecord[]> {
  try {
    return await database.vodProgress.where('updatedAt').aboveOrEqual(updatedAfter).toArray();
  } catch {
    return [];
  }
}

export async function deleteVodProgressBefore(updatedBefore: number): Promise<void> {
  try {
    await database.vodProgress.where('updatedAt').below(updatedBefore).delete();
  } catch {
    // Cleanup can retry on the next page load.
  }
}

export async function saveVodProgress(progress: VodProgressRecord): Promise<void> {
  try {
    await database.vodProgress.put(progress);
  } catch {
    // Resume remains available for the current page.
  }
}

export async function deleteVodProgress(videoId: string): Promise<void> {
  try {
    await database.vodProgress.delete(videoId);
  } catch {
    // Cleanup can retry on the next page load.
  }
}
