interface CatchUpAnimation {
  frame: number;
  lastFrame: number;
  deadline: number;
  remaining: number;
}

interface ChatViewport {
  tail: Element | null;
  bottom: number;
  duration: number;
  lastAppend: number;
  expectedTop: number;
}

function getAppendedHeight(previous: Element, tail: Element, maxLag: number): number {
  if (previous.parentElement !== tail.parentElement) return maxLag;
  return tail.getBoundingClientRect().bottom - previous.getBoundingClientRect().bottom;
}

export function createChatCatchUp(scroller: HTMLElement) {
  const viewport: ChatViewport = { tail: null, bottom: 0, duration: 0, lastAppend: 0, expectedTop: scroller.scrollTop };
  let animation: CatchUpAnimation | null = null;

  function write(top: number): void {
    scroller.scrollTop = top;
    viewport.expectedTop = scroller.scrollTop;
  }

  function cancelAnimation(): void {
    if (animation) cancelAnimationFrame(animation.frame);
    animation = null;
  }

  function stop(): void {
    cancelAnimation();
    viewport.tail = null;
    viewport.lastAppend = 0;
  }

  function advance(time: number): void {
    if (!animation) return;
    const { deadline, lastFrame, remaining } = animation;
    const timeLeft = Math.max(0, deadline - time);
    const fraction = lastFrame < deadline ? Math.min(1, timeLeft / (deadline - lastFrame)) : 0;
    const distance = remaining * (fraction * fraction);
    if (distance < 0.5) {
      animation = null;
      write(scroller.scrollHeight);
      return;
    }

    write(viewport.bottom - distance);
    animation.remaining = distance;
    animation.lastFrame = Math.max(lastFrame, time);
    animation.frame = requestAnimationFrame(advance);
  }

  function follow(list: HTMLElement | null, duration: number): void {
    const tail = list?.lastElementChild ?? null;
    const height = scroller.clientHeight;
    const bottom = Math.max(0, scroller.scrollHeight - height);
    if (!duration || !viewport.tail || !tail || !height || scroller.ownerDocument.hidden) {
      stop();
      write(scroller.scrollHeight);
    } else if (tail !== viewport.tail || bottom !== viewport.bottom || duration !== viewport.duration) {
      const appended = tail !== viewport.tail;
      const maxLag = Math.min(bottom, height);
      const travel = appended ? getAppendedHeight(viewport.tail, tail, maxLag) : bottom - viewport.bottom;
      const distance = Math.max(0, Math.min((animation?.remaining ?? 0) + travel, maxLag));
      const spacer = list?.firstElementChild;
      const remaining =
        distance > 0 && spacer?.classList.contains('zenx-chat-spacer')
          ? Math.min(distance, Math.max(0, bottom - spacer.clientHeight))
          : distance;
      const now = performance.now();
      const settleTime =
        appended && viewport.lastAppend && travel > 0
          ? Math.min(duration, ((now - viewport.lastAppend) * maxLag) / travel)
          : duration;

      write(bottom - remaining);
      if (remaining) {
        animation = {
          frame: animation?.frame ?? requestAnimationFrame(advance),
          lastFrame: animation?.lastFrame ?? now,
          deadline: now + settleTime,
          remaining,
        };
      } else {
        cancelAnimation();
      }
      if (appended) viewport.lastAppend = now;
    } else if (!animation && Math.abs(scroller.scrollTop - bottom) > 1) {
      write(scroller.scrollHeight);
    }
    viewport.bottom = bottom;
    viewport.tail = tail;
    viewport.duration = duration;
  }

  return { follow, stop, getExpectedTop: () => viewport.expectedTop };
}
