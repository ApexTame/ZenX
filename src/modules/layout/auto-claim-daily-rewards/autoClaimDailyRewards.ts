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

interface RewardClaimProps {
  isClaimEnabled: boolean;
  isClaimLoading: boolean;
  onClaim: () => void;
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

  let dialog: RewardDialogProps | null = null;
  let refetch: (() => Promise<unknown>) | null = null;
  let refreshTimer = 0;
  let closeTimer = 0;
  let refreshing = false;
  let stopped = false;
  let openedByModule = false;
  let nextAttemptAt = 0;
  let pendingRewardId: string | null = null;
  let claimConfirmed = false;
  let resultVisible = false;

  const closePreview = (): void => {
    if (openedByModule) dialog?.setIsOpen(false);
    openedByModule = false;
    pendingRewardId = null;
    claimConfirmed = false;
    resultVisible = false;
    pageWindow.clearTimeout(closeTimer);
    closeTimer = 0;
  };
  const scheduleResultClose = (): void => {
    pageWindow.clearTimeout(closeTimer);
    closeTimer =
      resultVisible && pageDocument.visibilityState === 'visible'
        ? pageWindow.setTimeout(closePreview, rewardResultDuration)
        : 0;
  };
  const scheduleRefresh = (delay: number): void => {
    pageWindow.clearTimeout(refreshTimer);
    if (!stopped && refetch) refreshTimer = pageWindow.setTimeout(() => refresh(), delay);
  };
  const refresh = async (): Promise<void> => {
    if (stopped || refreshing || !refetch) return;
    if (pageDocument.visibilityState !== 'visible') {
      scheduleRefresh(minute);
      return;
    }
    refreshing = true;
    try {
      await refetch();
    } catch (error: unknown) {
      if (!stopped) log.warn('Could not refresh daily rewards', error);
    } finally {
      refreshing = false;
      if (!stopped) synchronize();
    }
  };
  const synchronize = (): void => {
    if (!dialog || stopped) return;
    const reward = getDailyReward(dialog.challenges);
    if (reward?.id === pendingRewardId && reward.status === 'claimed' && !claimConfirmed) {
      log.info('Daily reward claimed');
      claimConfirmed = true;
      scheduleResultClose();
    }
    scheduleRefresh(getRewardRefreshDelay(reward));
    if (
      reward?.status === 'claimable' &&
      !dialog.isLoading &&
      !dialog.isOpen &&
      pageDocument.visibilityState === 'visible' &&
      Date.now() >= nextAttemptAt &&
      !findReactComponent<{ role?: string }>(
        (fiber) => fiber.memoizedProps?.role === 'dialog' || fiber.memoizedProps?.role === 'alertdialog',
        getReactRoot(pageDocument),
      )
    ) {
      openedByModule = true;
      nextAttemptAt = Date.now() + minute;
      dialog.setIsOpen(true);
      closeTimer = pageWindow.setTimeout(closePreview, rewardPreviewDuration);
    }
  };
  const stopDialog = watchReactComponents<RewardDialogProps, RewardDialogProps>({
    document: pageDocument,
    prop: 'challenges',
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        !Array.isArray(props?.challenges) ||
        typeof props.setIsOpen !== 'function' ||
        typeof props.isOpen !== 'boolean'
      )
        return null;
      if (!getReactHost(fiber)) return null;
      const reward = getDailyReward(props.challenges);
      return {
        key: JSON.stringify([props.isOpen, props.isLoading, reward]),
        data: props,
      };
    },
    hook: (fiber, props) => {
      dialog = props;
      refetch = getRewardRefetch(fiber);
      if (!props.isOpen) closePreview();
      synchronize();
      if (props.isLoading && !props.challenges.length) refresh();
      return (): void => {
        if (dialog !== props) return;
        dialog = null;
        refetch = null;
        pageWindow.clearTimeout(refreshTimer);
      };
    },
  });
  const stopClaim = watchReactComponents<RewardClaimProps, { props: RewardClaimProps; rewardId: string }>({
    document: pageDocument,
    prop: 'isClaimEnabled',
    enabled: () => openedByModule,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (!props?.isClaimEnabled || props.isClaimLoading || typeof props.onClaim !== 'function') return null;
      const parent = findFiberParent<{ challenge?: unknown }>(fiber, (candidate) =>
        Boolean(candidate.memoizedProps?.challenge),
      );
      const reward = getDailyReward([parent?.memoizedProps?.challenge]);
      if (!reward || reward.status !== 'claimable') return null;
      return { key: reward.id, data: { props, rewardId: reward.id } };
    },
    hook: (_fiber, { props, rewardId }) => {
      if (
        !stopped &&
        openedByModule &&
        !pendingRewardId &&
        dialog?.isOpen &&
        getDailyReward(dialog.challenges)?.id === rewardId
      ) {
        pendingRewardId = rewardId;
        try {
          props.onClaim();
        } catch (error: unknown) {
          log.warn('Could not claim the daily reward', error);
          closePreview();
        }
      }
      return (): void => undefined;
    },
  });
  const stopReveal = watchReactComponents<RewardRevealProps, string>({
    document: pageDocument,
    prop: 'dispatchReveal',
    enabled: () => openedByModule && Boolean(pendingRewardId),
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        !openedByModule ||
        !pendingRewardId ||
        typeof props?.dispatchReveal !== 'function' ||
        (props.reveal?.phase !== 'celebrate' && props.reveal?.phase !== 'instant')
      )
        return null;
      const parent = findFiberParent<{ challenge?: unknown }>(fiber, (candidate) =>
        Boolean(candidate.memoizedProps?.challenge),
      );
      const reward = getDailyReward([parent?.memoizedProps?.challenge]);
      return reward?.id === pendingRewardId ? { key: reward.id, data: reward.id } : null;
    },
    hook: () => {
      resultVisible = true;
      scheduleResultClose();
      return (): void => {
        resultVisible = false;
        pageWindow.clearTimeout(closeTimer);
        closeTimer = 0;
      };
    },
  });
  const onVisibilityChange = (): void => {
    if (resultVisible) scheduleResultClose();
    if (pageDocument.visibilityState === 'visible') refresh();
  };
  pageDocument.addEventListener('visibilitychange', onVisibilityChange);

  return (): void => {
    stopped = true;
    pageWindow.clearTimeout(refreshTimer);
    closePreview();
    stopReveal();
    stopClaim();
    stopDialog();
    pageDocument.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
