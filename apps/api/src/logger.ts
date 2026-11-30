const LEVELS = ['debug', 'info', 'warn', 'error'] as const

export type LogLevel = (typeof LEVELS)[number]

export type LogFields = Record<string, unknown>

export interface Logger {
  debug: (message: string, fields?: LogFields) => void
  info: (message: string, fields?: LogFields) => void
  warn: (message: string, fields?: LogFields) => void
  error: (message: string, fields?: LogFields) => void
  devOutput: (text: string) => void
}

const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'currentpassword',
  'newpassword',
  'token',
  'key',
  'secret',
  'email',
])

function redact(value: unknown, depth: number): unknown {
  if (depth > 4 || typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1))
  return redactRecord(Object.entries(value), depth)
}

function redactRecord(entries: [string, unknown][], depth: number): LogFields {
  return Object.fromEntries(
    entries.map(([key, item]) => [
      key,
      REDACTED_KEYS.has(key.toLowerCase()) ? '[redacted]' : redact(item, depth + 1),
    ]),
  )
}

export function createLogger(level: LogLevel): Logger {
  const threshold = LEVELS.indexOf(level)
  function write(current: LogLevel, message: string, fields?: LogFields): void {
    if (LEVELS.indexOf(current) < threshold) return
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level: current,
      message,
      ...redactRecord(Object.entries(fields ?? {}), 0),
    })
    if (current === 'error' || current === 'warn') console.error(line)
    else console.log(line)
  }
  return {
    debug: (message, fields) => {
      write('debug', message, fields)
    },
    info: (message, fields) => {
      write('info', message, fields)
    },
    warn: (message, fields) => {
      write('warn', message, fields)
    },
    error: (message, fields) => {
      write('error', message, fields)
    },
    devOutput: (text) => {
      console.log(text)
    },
  }
}

export function createSilentLogger(): Logger {
  const nothing = (): void => undefined
  return { debug: nothing, info: nothing, warn: nothing, error: nothing, devOutput: nothing }
}
