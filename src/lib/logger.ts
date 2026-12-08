type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_VALUES: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const MIN_LEVEL: LogLevel =
  process.env.NODE_ENV === "production" ? "info" : "debug";

interface LogEntry {
  level: LogLevel;
  msg: string;
  timestamp: string;
  [key: string]: unknown;
}

function shouldLog(level: LogLevel): boolean {
  return LEVEL_VALUES[level] >= LEVEL_VALUES[MIN_LEVEL];
}

function formatEntry(entry: LogEntry): string {
  if (process.env.NODE_ENV === "production") {
    return JSON.stringify(entry);
  }
  // Pretty format for development
  const { level, msg, timestamp, ...rest } = entry;
  const extra =
    Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : "";
  return `[${timestamp}] ${level.toUpperCase()} ${msg}${extra}`;
}

function emit(
  level: LogLevel,
  msg: string,
  bindings: Record<string, unknown>,
  data: Record<string, unknown>,
): void {
  if (!shouldLog(level)) return;
  const entry: LogEntry = {
    level,
    msg,
    timestamp: new Date().toISOString(),
    ...bindings,
    ...data,
  };
  const formatted = formatEntry(entry);
  if (level === "error") console.error(formatted);
  else if (level === "warn") console.warn(formatted);
  else console.log(formatted);
}

export interface Logger {
  debug(msg: string, data?: Record<string, unknown>): void;
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export function createLogger(
  bindings: Record<string, unknown> = {},
): Logger {
  return {
    debug: (msg, data = {}) => emit("debug", msg, bindings, data),
    info: (msg, data = {}) => emit("info", msg, bindings, data),
    warn: (msg, data = {}) => emit("warn", msg, bindings, data),
    error: (msg, data = {}) => emit("error", msg, bindings, data),
    child: (extra) => createLogger({ ...bindings, ...extra }),
  };
}

export const logger = createLogger();

/** One link of a cause chain: `Name: message [CODE]`. */
function describeOne(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const code = (e as { code?: unknown }).code;
  return `${e.name}: ${e.message}${typeof code === "string" || typeof code === "number" ? ` [${code}]` : ""}`;
}

/** What `e` wraps: storage-js keeps the thrown error as `originalError`, everything else as `cause`. */
function wrapped(e: unknown): unknown {
  if (typeof e !== "object" || e === null) return undefined;
  const { originalError, cause } = e as { originalError?: unknown; cause?: unknown };
  return originalError ?? cause;
}

/**
 * The reasons BEHIND an error, for a log line, or null when it wraps none. undici throws a bare
 * `TypeError: fetch failed` and keeps the real reason (a reset socket, a DNS miss, a connect timeout) in
 * `cause`; supabase-js storage wraps that once more as `originalError`. `String(err)` drops all of it.
 * A link that only repeats the message above it is skipped. Query strings are cut: a signed URL never
 * reaches a log.
 */
export function errorCause(err: unknown): string | null {
  const parts: string[] = [];
  let above = err;
  for (let depth = 0; depth < 5; depth++) {
    const next = wrapped(above);
    if (next === undefined || next === null) break;
    const sameMessage = next instanceof Error && above instanceof Error && next.message === above.message;
    if (!sameMessage) parts.push(describeOne(next));
    above = next;
  }
  return parts.length > 0 ? parts.join(" <- ").replace(/\?\S*/g, "") : null;
}
