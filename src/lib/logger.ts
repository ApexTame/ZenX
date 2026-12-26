export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const levelColors: Record<LogLevel, string> = {
  debug: '#268BD2',
  info: '#39FF14',
  warn: '#FF5E00',
  error: '#FF3131',
};

function write(level: LogLevel, message: string, arguments_: unknown[]): void {
  const method = level === 'debug' ? 'log' : level;
  globalThis.console[method](
    '%c[ZenX]%c [%s]%c %s',
    'color: #4F69FF; font-weight: 700;',
    `color: ${levelColors[level]}; font-weight: 700;`,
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
