import { canClaimDrop, mergeDropProgress } from '~/modules/layout/auto-claim-drops/dropCampaigns';
import type { DropCampaign } from '~/types/drops';
import { claimDrop, getDropCampaigns, getDropInventory } from '~/lib/Kick/getDrops';
import { findReactComponent } from '~/composables/UseReactHook';
import { log } from '~/lib/logger';

interface DropsSnapshot {
  campaigns: DropCampaign[];
  ready: boolean;
  loading: boolean;
  error: string | null;
  claimingId: string | null;
  claimErrors: Record<string, string>;
}

interface DropsState {
  snapshot: DropsSnapshot;
  campaigns: DropCampaign[];
  campaignsUpdatedAt: number;
  automatic: boolean;
  timer: number;
  request: AbortController | null;
}

const refreshInterval = 2 * 60_000;
const campaignCacheDuration = 10 * 60_000;
const retryDelay = 10 * 60_000;
const listeners = new Set<() => void>();
const attempts = new Map<string, number>();
const state: DropsState = {
  snapshot: {
    campaigns: [],
    ready: false,
    loading: false,
    error: null,
    claimingId: null,
    claimErrors: {},
  },
  campaigns: [],
  campaignsUpdatedAt: 0,
  automatic: false,
  timer: 0,
  request: null,
};

function publish(update: Partial<DropsSnapshot>): void {
  state.snapshot = { ...state.snapshot, ...update };
  listeners.forEach((listener) => listener());
}

function isActive(): boolean {
  return state.automatic || listeners.size > 0;
}

function stopIdleRequests(): void {
  if (isActive()) return;
  window.clearTimeout(state.timer);
  state.timer = 0;
  state.request?.abort();
}

interface DropsQueryClient {
  invalidateQueries: (options: { queryKey: string[]; refetchType: 'all' }) => Promise<unknown>;
}

async function refreshNativeDrops(): Promise<void> {
  const provider = findReactComponent<{ client?: DropsQueryClient }>(
    (fiber) => typeof fiber.memoizedProps?.client?.invalidateQueries === 'function',
  );
  await provider?.memoizedProps?.client?.invalidateQueries({ queryKey: ['Drops'], refetchType: 'all' });
}

async function claimReadyDrops(signal: AbortSignal): Promise<void> {
  if (
    !state.automatic ||
    !state.snapshot.campaigns.some((campaign) => campaign.rewards.some((reward) => canClaimDrop(campaign, reward)))
  )
    return;
  if (!navigator.locks) throw new Error('Automatic claiming is not supported in this browser.');
  await navigator.locks.request('zenx-auto-claim-drops', { ifAvailable: true }, async (lock): Promise<void> => {
    if (!lock || !state.automatic || signal.aborted) return;
    // Another tab may have claimed a reward since our previous progress update.
    const current = mergeDropProgress(state.campaigns, await getDropInventory(signal));
    publish({ campaigns: current });
    let claimed = false;
    for (const campaign of current) {
      for (const reward of campaign.rewards) {
        if (!state.automatic || signal.aborted) return;
        if (!canClaimDrop(campaign, reward) || Date.now() < (attempts.get(reward.id) ?? 0)) continue;
        attempts.set(reward.id, Date.now() + retryDelay);
        const errors = { ...state.snapshot.claimErrors };
        delete errors[reward.id];
        publish({ claimingId: reward.id, claimErrors: errors });
        try {
          await claimDrop(campaign.id, reward.id, signal);
          claimed = true;
          publish({
            campaigns: state.snapshot.campaigns.map((entry) => ({
              ...entry,
              rewards: entry.rewards.map((entry) => (entry.id === reward.id ? { ...entry, claimed: true } : entry)),
            })),
          });
        } catch {
          if (signal.aborted) return;
          publish({
            claimErrors: {
              ...state.snapshot.claimErrors,
              [reward.id]: 'Could not claim this reward. ZenX will retry later.',
            },
          });
        } finally {
          publish({ claimingId: null });
        }
      }
    }
    if (claimed && !signal.aborted) {
      publish({ campaigns: mergeDropProgress(state.campaigns, await getDropInventory(signal)) });
      await refreshNativeDrops().catch((error: unknown) =>
        log.warn('Could not refresh the native Drops cache.', error),
      );
    }
  });
}

export function readDrops(): DropsSnapshot {
  return state.snapshot;
}

export async function refreshDrops(refreshCampaigns = false): Promise<void> {
  if (state.request || !isActive()) return;
  window.clearTimeout(state.timer);
  if (!['kick.com', 'www.kick.com'].includes(location.hostname)) {
    publish({ ready: true, error: 'Open ZenX settings on Kick to view your Drops.' });
    return;
  }
  const controller = new AbortController();
  state.request = controller;
  publish({ loading: true, error: null });
  try {
    const [available, inventory] = await Promise.all([
      !refreshCampaigns && Date.now() - state.campaignsUpdatedAt < campaignCacheDuration
        ? state.campaigns
        : getDropCampaigns(controller.signal),
      getDropInventory(controller.signal),
    ]);
    if (controller.signal.aborted) return;
    if (available !== state.campaigns) state.campaignsUpdatedAt = Date.now();
    state.campaigns = available;
    const current = mergeDropProgress(state.campaigns, inventory);
    const rewardIds = new Set(current.flatMap((campaign) => campaign.rewards.map((reward) => reward.id)));
    for (const id of attempts.keys()) if (!rewardIds.has(id)) attempts.delete(id);
    publish({
      campaigns: current,
      ready: true,
      claimErrors: Object.fromEntries(Object.entries(state.snapshot.claimErrors).filter(([id]) => rewardIds.has(id))),
    });
    await claimReadyDrops(controller.signal);
  } catch (error: unknown) {
    if (!controller.signal.aborted) {
      controller.abort();
      const needsLogin = error instanceof Error && /\((401|403)\)/u.test(error.message);
      if (needsLogin) attempts.clear();
      publish({
        ready: true,
        campaigns: needsLogin ? [] : state.snapshot.campaigns,
        claimErrors: needsLogin ? {} : state.snapshot.claimErrors,
        error: needsLogin ? 'Sign in to Kick to see your Drop progress.' : 'Could not load your Drops. Try refreshing.',
      });
    }
  } finally {
    state.request = null;
    publish({ loading: false });
    if (isActive())
      state.timer = window.setTimeout(
        () => refreshDrops(),
        state.snapshot.error ? retryDelay : controller.signal.aborted ? 0 : refreshInterval,
      );
  }
}

export function subscribeDrops(listener: () => void): () => void {
  listeners.add(listener);
  refreshDrops();
  return (): void => {
    listeners.delete(listener);
    stopIdleRequests();
  };
}

export function startAutoClaimDrops(): () => void {
  if (window.self !== window.top) return (): void => undefined;
  state.automatic = true;
  refreshDrops();
  return (): void => {
    state.automatic = false;
    stopIdleRequests();
  };
}
