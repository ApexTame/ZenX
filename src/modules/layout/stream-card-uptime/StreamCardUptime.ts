interface NativeElement {
  $$typeof: symbol;
  type: unknown;
  key: string | null;
  ref: null;
  props: Record<string, unknown>;
}

interface UptimeProps {
  symbol: symbol;
  startedAt: number;
}

interface ReactClassUpdater {
  enqueueSetState: (instance: StreamCardUptime, state: { now: number }, callback: null, name: string) => void;
}

const badges = new Set<StreamCardUptime>();
let active = false;
let timer = 0;

function formatUptime(startedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function syncTimer(): void {
  if (active && badges.size && !timer) {
    timer = window.setInterval(() => badges.forEach((badge) => badge.refresh()), 60_000);
  } else if ((!active || !badges.size) && timer) {
    window.clearInterval(timer);
    timer = 0;
  }
}

class StreamCardUptime {
  props: UptimeProps;
  state = { now: Date.now() };
  context: unknown;
  refs: Record<string, unknown> = {};
  private updater: ReactClassUpdater;

  constructor(props: UptimeProps, context: unknown, updater: ReactClassUpdater) {
    this.props = props;
    this.context = context;
    this.updater = updater;
  }

  componentDidMount(): void {
    badges.add(this);
    syncTimer();
  }

  componentWillUnmount(): void {
    badges.delete(this);
    syncTimer();
  }

  refresh(): void {
    this.updater.enqueueSetState(this, { now: Date.now() }, null, 'StreamCardUptime');
  }

  render(): NativeElement | null {
    if (!active) return null;
    const label = formatUptime(this.props.startedAt, this.state.now);
    return {
      $$typeof: this.props.symbol,
      type: 'span',
      key: null,
      ref: null,
      props: { className: 'zenx-stream-card-uptime', title: `Live for ${label}`, children: label },
    };
  }
}

Reflect.set(StreamCardUptime.prototype, 'isReactComponent', {});

export function createStreamCardUptimeElement(symbol: symbol, startedAt: number): NativeElement {
  return {
    $$typeof: symbol,
    type: StreamCardUptime,
    key: 'zenx-stream-card-uptime',
    ref: null,
    props: { symbol, startedAt },
  };
}

export function setStreamCardUptimeActive(enabled: boolean): void {
  active = enabled;
  badges.forEach((badge) => badge.refresh());
  syncTimer();
}
