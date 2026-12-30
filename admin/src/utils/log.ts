import pino from "pino"

const logger = pino({ level: import.meta.env.DEV ? "debug" : "info" })

export function logError(ctx: string, err: unknown): never {
  logger.error({ ctx, err }, "error")
  return undefined as never
}
