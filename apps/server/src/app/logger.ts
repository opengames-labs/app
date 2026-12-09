import type { FastifyServerOptions } from "fastify";
import type { AppConfig } from "../config/index.ts";

/**
 * Sensitive headers and fields that must never be written to Pino JSON logs.
 */
const REDACTED_LOG_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];

/**
 * Builds Pino logger options for Fastify.
 * Emits structured JSON in production and human-readable output in local dev.
 */
export function createLoggerOptions(
  config: Pick<AppConfig, "nodeEnv" | "logLevel">,
): FastifyServerOptions["logger"] {
  const baseOptions = {
    level: config.logLevel,
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: "[REDACTED]",
    },
  };

  if (config.nodeEnv === "development") {
    return {
      ...baseOptions,
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      },
    };
  }

  return baseOptions;
}
