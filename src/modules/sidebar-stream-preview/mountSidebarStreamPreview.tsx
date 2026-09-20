import { createRoot } from 'react-dom/client';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { getChannelStreamTitle } from '~/lib/Kick/getChannel';
import { SidebarStreamPreviewCard } from '~/modules/sidebar-stream-preview/SidebarStreamPreviewCard';
import {
  getSidebarChannelSlug,
  getSidebarPreviewPosition,
  normalizeSidebarPreviewDelay,
  SidebarPreviewAudioSettingId,
  SidebarPreviewDelaySettingId,
} from '~/modules/sidebar-stream-preview/sidebarStreamPreview';

const sidebarChannelSelector = 'a[data-testid^="sidebar-"][data-testid*="-channel-"]';

interface SidebarChannelDetails {
  avatarUrl: string;
  channelName: string;
  detail: string;
  slug: string;
  viewerCount: string;
}

function findSidebarChannel(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const row = target.closest(sidebarChannelSelector);
  return row instanceof HTMLAnchorElement ? row : null;
}

function isInsideRow(row: HTMLAnchorElement, target: EventTarget | null): boolean {
  return target instanceof Node && row.contains(target);
}

function isLiveSidebarChannel(row: HTMLAnchorElement): boolean {
  return Boolean(row.querySelector('.bg-green-500, .ring-green-500, [class*="bg-kick-voltGreen"]'));
}

function getSidebarChannelDetails(row: HTMLAnchorElement): SidebarChannelDetails | null {
  const slug = getSidebarChannelSlug(row.href);
  if (!slug || !isLiveSidebarChannel(row)) return null;

  const image = row.querySelector<HTMLImageElement>('img');
  const channelName = image?.alt.trim() || slug;
  const detail = [...row.querySelectorAll('span')]
    .map((element) => element.textContent?.trim() ?? '')
    .find((text) => text && text !== channelName && !/^\d+(?:\.\d+)?[KMB]?$/iu.test(text));
  const viewerCount = [...row.querySelectorAll<HTMLElement>('[title]')]
    .find((element) => /^\d+$/u.test(element.title))
    ?.textContent?.trim();

  return {
    avatarUrl: image?.currentSrc || image?.src || '',
    channelName,
    detail: detail ?? '',
    slug,
    viewerCount: viewerCount ?? '',
  };
}

export function mountSidebarStreamPreview(): () => void {
  const host = document.createElement('div');
  host.className = 'zenx-sidebar-stream-preview-root';
  document.body.append(host);
  const root = createRoot(host);
  let activeRow: HTMLAnchorElement | null = null;
  let hoverTimer = 0;
  let audioEnabled = readModuleSetting(SidebarPreviewAudioSettingId) === true;
  let hoverDelay = normalizeSidebarPreviewDelay(readModuleSetting(SidebarPreviewDelaySettingId));
  let titleRequest: AbortController | null = null;
  const streamTitles = new Map<string, string>();

  const hide = (): void => {
    window.clearTimeout(hoverTimer);
    hoverTimer = 0;
    titleRequest?.abort();
    titleRequest = null;
    activeRow = null;
    root.render(null);
  };

  const render = (row: HTMLAnchorElement, details: SidebarChannelDetails, streamTitle: string): void => {
    const position = getSidebarPreviewPosition(row.getBoundingClientRect(), window.innerWidth, window.innerHeight);
    root.render(
      <SidebarStreamPreviewCard
        key={details.slug}
        audioEnabled={audioEnabled}
        avatarUrl={details.avatarUrl}
        channelName={details.channelName}
        detail={details.detail}
        position={position}
        slug={details.slug}
        streamTitle={streamTitle}
        viewerCount={details.viewerCount}
      />,
    );
  };

  const show = (row: HTMLAnchorElement): void => {
    hoverTimer = 0;
    const details = getSidebarChannelDetails(row);
    if (!details || !row.isConnected) return;

    activeRow = row;
    const cachedTitle = streamTitles.get(details.slug);
    render(row, details, cachedTitle ?? '');
    if (cachedTitle !== undefined) return;

    titleRequest?.abort();
    const request = new AbortController();
    titleRequest = request;
    void getChannelStreamTitle(details.slug, request.signal)
      .then((streamTitle) => {
        if (request.signal.aborted || activeRow !== row) return;
        streamTitles.set(details.slug, streamTitle);
        render(row, details, streamTitle);
      })
      .catch(() => undefined);
  };

  const schedule = (row: HTMLAnchorElement): void => {
    window.clearTimeout(hoverTimer);
    root.render(null);
    activeRow = row;
    hoverTimer = window.setTimeout(() => show(row), hoverDelay * 1_000);
  };

  const handlePointerOver = (event: PointerEvent): void => {
    const row = findSidebarChannel(event.target);
    if (!row || row === activeRow) return;
    schedule(row);
  };

  const handlePointerOut = (event: PointerEvent): void => {
    const row = findSidebarChannel(event.target);
    if (!row || row !== activeRow || isInsideRow(row, event.relatedTarget)) return;
    hide();
  };

  const handleFocusIn = (event: FocusEvent): void => {
    const row = findSidebarChannel(event.target);
    if (row && row !== activeRow) schedule(row);
  };

  const handleFocusOut = (event: FocusEvent): void => {
    const row = findSidebarChannel(event.target);
    if (!row || row !== activeRow || isInsideRow(row, event.relatedTarget)) return;
    hide();
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') hide();
  };

  const handleScroll = (event: Event): void => {
    const target = event.target;
    if (target === window || (activeRow && target instanceof Node && target.contains(activeRow))) hide();
  };

  document.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('pointerout', handlePointerOut);
  document.addEventListener('focusin', handleFocusIn);
  document.addEventListener('focusout', handleFocusOut);
  document.addEventListener('keydown', handleKeyDown);
  window.addEventListener('resize', hide);
  window.addEventListener('scroll', handleScroll, true);
  const unsubscribeAudio = subscribeModuleSetting(SidebarPreviewAudioSettingId, (value) => {
    audioEnabled = value === true;
    if (activeRow) show(activeRow);
  });
  const unsubscribeDelay = subscribeModuleSetting(SidebarPreviewDelaySettingId, (value) => {
    hoverDelay = normalizeSidebarPreviewDelay(value);
    if (hoverTimer && activeRow) schedule(activeRow);
  });

  return (): void => {
    hide();
    unsubscribeAudio();
    unsubscribeDelay();
    document.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('pointerout', handlePointerOut);
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    document.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('resize', hide);
    window.removeEventListener('scroll', handleScroll, true);
    root.unmount();
    host.remove();
  };
}
