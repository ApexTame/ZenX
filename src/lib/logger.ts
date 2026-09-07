/**
 * Small, shared console logger for the extension runtime.
 * Prefixes stay consistent so browser logs can be filtered by `[ZenX]`.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const levelColors: Record<LogLevel, string> = {
  debug: '#268BD2',
  info: '#39FF14',
  warn: '#FF5E00',
  error: '#FF3131',
};

type ConsoleMethod = (...arguments_: unknown[]) => void;

function getConsoleMethod(level: LogLevel): ConsoleMethod {
  if (level === 'debug') return globalThis.console.log.bind(globalThis.console);
  if (level === 'info') return globalThis.console.info.bind(globalThis.console);
  if (level === 'warn') return globalThis.console.warn.bind(globalThis.console);
  return globalThis.console.error.bind(globalThis.console);
}

export function getLogColor(level: LogLevel): string {
  return levelColors[level];
}

export function getLogPrefix(level: LogLevel): string {
  return `[ZenX] [${level.toUpperCase()}]`;
}

function write(level: LogLevel, message: string, arguments_: unknown[]): void {
  getConsoleMethod(level)(
    '%c[ZenX]%c [%s]%c %s',
    'color: #4F69FF; font-weight: 700;',
    `color: ${getLogColor(level)}; font-weight: 700;`,
    level.toUpperCase(),
    'color: #D4D4D4;',
    message,
    ...arguments_,
  );
}

export const log = {
  debug(message: string, ...arguments_: unknown[]): void {
    write('debug', message, arguments_);
  },

  info(message: string, ...arguments_: unknown[]): void {
    write('info', message, arguments_);
  },

  warn(message: string, ...arguments_: unknown[]): void {
    write('warn', message, arguments_);
  },

  error(message: string, ...arguments_: unknown[]): void {
    write('error', message, arguments_);
  },
};
