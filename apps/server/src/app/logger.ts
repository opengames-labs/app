import { type Logger, type LoggerOptions, pino } from "pino";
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
 * Creates the Pino logger shared by Fastify (`loggerInstance`) and startup
 * error handling. Uses colorized `pino-pretty` output only when `nodeEnv` is
 * `"development"`, falling back to structured JSON otherwise.
 */
export function createLogger(config: Pick<AppConfig, "nodeEnv" | "logLevel">): Logger {
  const baseOptions: LoggerOptions = {
    level: config.logLevel,
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: "[REDACTED]",
    },
  };

  if (config.nodeEnv === "development") {
    return pino({
      ...baseOptions,
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      },
    });
  }

  return pino(baseOptions);
}
