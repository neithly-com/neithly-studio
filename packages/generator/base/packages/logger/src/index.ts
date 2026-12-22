import type { RuntimeEnv } from "@repo/env";
import { createEnv } from "@t3-oss/env-core";
import { type LevelWithSilent, type LoggerOptions, pino } from "pino";
import { z } from "zod";

export function loggerEnv(runtimeEnv: RuntimeEnv = process.env) {
  return createEnv({
    server: {
      LOG_LEVEL: z
        .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
        .default("info"),
    },
    runtimeEnv,
    emptyStringAsUndefined: true,
  });
}

/** pino's options, and those of pino-http, which writes the access log of the Nest apps. */
export function createLoggerOptions(level: LevelWithSilent): LoggerOptions & {
  autoLogging: { ignore: (request: { method?: string; url?: string }) => boolean };
  customLogLevel: (
    request: { method?: string; url?: string },
    response: { statusCode: number },
    error?: Error,
  ) => LevelWithSilent;
} {
  return {
    level,
    // ISO 8601 in UTC, which people and the collectors of OpenTelemetry read alike; `level` stays
    // a number, as they expect too.
    timestamp: pino.stdTimeFunctions.isoTime,
    // No headers: they hold cookies, tokens, the address of the client (X-Forwarded-For) and its
    // browser, a kilobyte a line. No query nor fragment either: a token, an email may be in them.
    serializers: {
      req: (request: { id: unknown; method: string; url?: string }) => ({
        id: request.id,
        method: request.method,
        url: request.url?.replace(/[?#].*$/s, ""),
      }),
      res: (response: { statusCode: number }) => ({ statusCode: response.statusCode }),
    },
    redact: {
      // The headers: dropped by the serializers above, which run first.
      paths: [
        // An HTTP client may put on its errors the URL it called, a token in it, and the body sent.
        "err.url",
        "err.requestBody",
        // pg-pool puts its client on an error: the user, the host, the secret key of its backend.
        "err.client",
      ],
      censor: "[redacted]",
    },
    // pino-http writes every answer at the level of one that went well: a failure is an error and
    // a refusal a warning, which the filter by level of the console and of a collector read.
    customLogLevel: (_request, response, error) => {
      if (response.statusCode >= 500) return "error";
      return response.statusCode >= 400 || error ? "warn" : "info";
    },
    // Docker checks the health every 10 s, and the console of the platform reads the admin API every
    // few seconds: a line each time would bury the others. Its writes are still logged.
    autoLogging: {
      ignore: ({ method, url = "" }) =>
        url === "/health" || (method === "GET" && url.startsWith("/admin/")),
    },
  };
}
