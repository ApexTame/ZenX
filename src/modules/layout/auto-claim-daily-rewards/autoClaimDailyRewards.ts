import { asRecord } from '~/common/objects';
import {
  findFiberParent,
  findReactComponent,
  getReactHost,
  getReactRoot,
  watchReactComponents,
} from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { log } from '~/lib/logger';

interface DailyReward {
  id: string;
  status: string;
  recurrence: 'daily';
  condition: { type: 'watch_time_minutes'; progress: number; threshold: number };
  window?: { starts_at?: string; ends_at?: string };
}

interface RewardDialogProps {
  challenges: unknown[];
  isLoading: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

interface RewardHubProps {
  variant: 'hub';
  challenges: unknown[];
  isRewardsOpen: boolean;
  onOpen: (challengeId: string) => void;
}

interface RewardDialog {
  reward: DailyReward | null;
  isLoading: boolean;
  isOpen: boolean;
  open: (challengeId: string) => void;
  close: () => void;
  panel: ReactFiber;
  isHub: boolean;
}

interface ActiveDialog extends RewardDialog {
  refetch: (() => Promise<unknown>) | null;
  refreshTimer: number;
  refreshing: boolean;
}

interface RewardPreview {
  panel: ReactFiber;
  rewardId: string;
  phase: 'opening' | 'claiming' | 'claimed';
  resultVisible: boolean;
  closeTimer: number;
}

interface HubClaimProps {
  mode: string;
  reward: {
    challenge: unknown;
    presentation: { isClaimEnabled: boolean };
    isClaimPending: boolean;
    hasClaimStarted: boolean;
    claim: () => void;
  };
}

interface RewardClaimProps {
  isClaimEnabled: boolean;
  isClaimLoading: boolean;
  onClaim: () => void;
}

interface ClaimAction {
  rewardId: string;
  claim: () => void;
}

interface RewardRevealProps {
  reveal: { phase: string };
  dispatchReveal: (event: unknown) => void;
}

const minute = 60_000;
const maximumRefreshDelay = 20 * minute;
const rewardPreviewDuration = 30_000;
const rewardResultDuration = 5_000;

export function getDailyReward(challenges: unknown[]): DailyReward | null {
  for (const value of challenges) {
    const challenge = asRecord(value);
    const condition = asRecord(challenge?.condition);
    if (
      typeof challenge?.id === 'string' &&
      typeof challenge.status === 'string' &&
      challenge.recurrence === 'daily' &&
      condition?.type === 'watch_time_minutes' &&
      typeof condition.progress === 'number' &&
      Number.isFinite(condition.progress) &&
      typeof condition.threshold === 'number' &&
      Number.isFinite(condition.threshold)
    ) {
      return value as DailyReward;
    }
  }
  return null;
}

export function getRewardRefreshDelay(reward: DailyReward | null, now = Date.now()): number {
  if (!reward || reward.status === 'claimable') return minute;
  const remaining = reward.condition.threshold - reward.condition.progress;
  const endsAt = Date.parse(reward.window?.ends_at ?? '');
  const delay =
    reward.status === 'in_progress' && remaining > 0
      ? remaining * minute
      : Number.isFinite(endsAt)
        ? endsAt - now + minute
        : maximumRefreshDelay;
  return Math.min(maximumRefreshDelay, Math.max(minute, delay));
}

function getRewardDialog(fiber: ReactFiber<RewardDialogProps | RewardHubProps>): RewardDialog | null {
  const props = fiber.memoizedProps;
  if (!Array.isArray(props?.challenges)) return null;
  if ('setIsOpen' in props) {
    if (typeof props.setIsOpen !== 'function' || typeof props.isOpen !== 'boolean') return null;
    return {
      reward: getDailyReward(props.challenges),
      isLoading: props.isLoading,
      isOpen: props.isOpen,
      panel: fiber,
      isHub: false,
      open: () => props.setIsOpen(true),
      close: () => props.setIsOpen(false),
    };
  }

  // The hub keeps its launcher mounted even when theatre mode hides the announcement.
  // Its sibling ClaimDialog owns the close callback.
  const hubPanel = fiber.sibling;
  const panel = asRecord(hubPanel?.memoizedProps);
  const setIsOpen = panel?.onIsOpenChange;
  if (
    !hubPanel ||
    props.variant !== 'hub' ||
    typeof props.onOpen !== 'function' ||
    typeof props.isRewardsOpen !== 'boolean' ||
    panel?.isOpen !== props.isRewardsOpen ||
    typeof setIsOpen !== 'function'
  )
    return null;

  return {
    reward: getDailyReward(props.challenges),
    isLoading: false,
    isOpen: props.isRewardsOpen,
    open: props.onOpen,
    close: () => setIsOpen(false),
    panel: hubPanel,
    isHub: true,
  };
}

function getRewardRefetch(fiber: ReactFiber): (() => Promise<unknown>) | null {
  for (let parent = fiber.return, depth = 0; parent && depth < 5; parent = parent.return, depth += 1) {
    for (let hook = parent.memoizedState; hook; hook = hook.next) {
      const query = asRecord(hook.memoizedState);
      const queryKey = asRecord(query?.options)?.queryKey;
      if (
        Array.isArray(queryKey) &&
        queryKey[0] === 'Gamification' &&
        queryKey[1] === 'getChallenges' &&
        queryKey[2] === true &&
        typeof query?.refetch === 'function'
      ) {
        return query.refetch as () => Promise<unknown>;
      }
    }
  }
  return null;
}

export function startAutoClaimDailyRewards(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView ?? window;
  if (pageWindow.self !== pageWindow.top) return (): void => undefined;

  let dialog: ActiveDialog | null = null;
  let preview: RewardPreview | null = null;
  let nextAttemptAt = 0;

  const resetPreview = (): void => {
    if (!preview) return;
    pageWindow.clearTimeout(preview.closeTimer);
    preview = null;
  };
  const closePreview = (): void => {
    if (!preview) return;
    resetPreview();
    dialog?.close();
  };
  const scheduleResultClose = (): void => {
    if (!preview?.resultVisible) return;
    pageWindow.clearTimeout(preview.closeTimer);
    preview.closeTimer =
      pageDocument.visibilityState === 'visible' ? pageWindow.setTimeout(closePreview, rewardResultDuration) : 0;
  };
  const scheduleRefresh = (delay: number): void => {
    if (!dialog?.refetch) return;
    pageWindow.clearTimeout(dialog.refreshTimer);
    dialog.refreshTimer = pageWindow.setTimeout(refresh, delay);
  };
  const refresh = async (): Promise<void> => {
    const current = dialog;
    if (!current?.refetch || current.refreshing) return;
    if (pageDocument.visibilityState !== 'visible') {
      scheduleRefresh(minute);
      return;
    }
    current.refreshing = true;
    try {
      await current.refetch();
    } catch (error: unknown) {
      if (dialog === current) log.warn('Could not refresh daily rewards', error);
    } finally {
      current.refreshing = false;
      if (dialog === current) synchronize();
    }
  };
  const synchronize = (retryBlocked = true): void => {
    if (!dialog) return;
    const { reward } = dialog;
    if (preview?.phase === 'claiming' && reward?.id === preview.rewardId && reward.status === 'claimed') {
      log.info('Daily reward claimed');
      preview.phase = 'claimed';
      scheduleResultClose();
    }
    scheduleRefresh(getRewardRefreshDelay(reward));
    if (
      reward?.status === 'claimable' &&
      !preview &&
      !dialog.isLoading &&
      !dialog.isOpen &&
      pageDocument.visibilityState === 'visible' &&
      Date.now() >= nextAttemptAt
    ) {
      const blocked = findReactComponent<{ role?: string }>(
        (fiber) => fiber.memoizedProps?.role === 'dialog' || fiber.memoizedProps?.role === 'alertdialog',
        getReactRoot(pageDocument),
      );
      if (!dialog.refetch) {
        pageWindow.clearTimeout(dialog.refreshTimer);
        // Without a query refresh, dismissing another dialog need not change the reward props.
        if (blocked && retryBlocked) {
          const current = dialog;
          current.refreshTimer = pageWindow.setTimeout(() => {
            if (dialog === current) synchronize(false);
          }, minute);
        }
      }
      if (blocked) return;
      nextAttemptAt = Date.now() + minute;
      preview = {
        panel: dialog.panel,
        rewardId: reward.id,
        phase: 'opening',
        resultVisible: false,
        closeTimer: pageWindow.setTimeout(closePreview, rewardPreviewDuration),
      };
      dialog.open(reward.id);
    }
  };
  const stopDialog = watchReactComponents<RewardDialogProps | RewardHubProps, RewardDialog>({
    document: pageDocument,
    prop: 'challenges',
    identify: (fiber) => {
      const props = getRewardDialog(fiber);
      if (!props || !getReactHost(fiber)) return null;
      return {
        key: JSON.stringify([props.isOpen, props.isLoading, props.reward]),
        data: props,
      };
    },
    hook: (fiber, props) => {
      const current = { ...props, refetch: getRewardRefetch(fiber), refreshTimer: 0, refreshing: false };
      dialog = current;
      if (!props.isOpen || (preview?.panel !== props.panel && preview?.panel !== props.panel.alternate)) resetPreview();
      synchronize();
      if (props.isLoading && !props.reward) refresh();
      return (): void => {
        pageWindow.clearTimeout(current.refreshTimer);
        if (dialog === current) dialog = null;
      };
    },
    afterSync: () => {
      if (!dialog) resetPreview();
    },
  });
  const belongsToPreview = (fiber: ReactFiber): boolean => {
    const panel = preview?.panel;
    return Boolean(panel && findFiberParent(fiber, (parent) => parent === panel || parent.alternate === panel, 100));
  };
  const claimReward = (_fiber: ReactFiber, { rewardId, claim }: ClaimAction): (() => void) => {
    if (
      preview?.phase === 'opening' &&
      preview.rewardId === rewardId &&
      dialog?.isOpen &&
      dialog.reward?.id === rewardId &&
      dialog.reward.status === 'claimable'
    ) {
      preview.phase = 'claiming';
      try {
        claim();
      } catch (error: unknown) {
        log.warn('Could not claim the daily reward', error);
        closePreview();
      }
    }
    return (): void => undefined;
  };
  const stopHubClaim = watchReactComponents<HubClaimProps, ClaimAction>({
    document: pageDocument,
    prop: 'reward',
    enabled: () => preview?.phase === 'opening' && dialog?.isHub === true,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      const reward = props?.reward;
      if (
        props?.mode !== 'idle' ||
        reward?.presentation?.isClaimEnabled !== true ||
        reward.isClaimPending ||
        reward.hasClaimStarted ||
        typeof reward.claim !== 'function'
      )
        return null;
      const daily = getDailyReward([reward.challenge]);
      if (daily?.status !== 'claimable' || !belongsToPreview(fiber)) return null;
      return { key: daily.id, data: { rewardId: daily.id, claim: reward.claim } };
    },
    hook: claimReward,
  });
  const stopClaim = watchReactComponents<RewardClaimProps, ClaimAction>({
    document: pageDocument,
    prop: 'isClaimEnabled',
    enabled: () => preview?.phase === 'opening' && dialog?.isHub === false,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        !props?.isClaimEnabled ||
        props.isClaimLoading ||
        typeof props.onClaim !== 'function' ||
        !belongsToPreview(fiber)
      )
        return null;
      const parent = findFiberParent<{ challenge?: unknown }>(fiber, (candidate) =>
        Boolean(candidate.memoizedProps?.challenge),
      );
      const reward = getDailyReward([parent?.memoizedProps?.challenge]);
      if (!reward || reward.status !== 'claimable') return null;
      return { key: reward.id, data: { rewardId: reward.id, claim: props.onClaim } };
    },
    hook: claimReward,
  });
  const stopReveal = watchReactComponents<RewardRevealProps, string>({
    document: pageDocument,
    prop: 'dispatchReveal',
    enabled: () => Boolean(preview && preview.phase !== 'opening'),
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        !preview ||
        typeof props?.dispatchReveal !== 'function' ||
        (props.reveal?.phase !== 'celebrate' && props.reveal?.phase !== 'instant') ||
        !belongsToPreview(fiber)
      )
        return null;
      const parent = findFiberParent<{ challenge?: unknown }>(fiber, (candidate) =>
        Boolean(candidate.memoizedProps?.challenge),
      );
      const reward = getDailyReward([parent?.memoizedProps?.challenge]);
      return reward?.id === preview.rewardId ? { key: reward.id, data: reward.id } : null;
    },
    hook: () => {
      const current = preview;
      if (!current) return (): void => undefined;
      current.resultVisible = true;
      scheduleResultClose();
      return (): void => {
        current.resultVisible = false;
        // Keep the pending close when Kick leaves the reveal phase with the panel still open.
        if (preview === current && !current.closeTimer) {
          current.closeTimer = pageWindow.setTimeout(closePreview, rewardPreviewDuration);
        }
      };
    },
  });
  const onVisibilityChange = (): void => {
    scheduleResultClose();
    if (pageDocument.visibilityState === 'visible') {
      if (dialog?.refetch) refresh();
      else synchronize();
    }
  };
  pageDocument.addEventListener('visibilitychange', onVisibilityChange);

  return (): void => {
    closePreview();
    stopReveal();
    stopHubClaim();
    stopClaim();
    stopDialog();
    pageDocument.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
