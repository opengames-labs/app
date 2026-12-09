import { createErrorEnvelope, type ErrorCode, OpenGamesError } from "@opengames-labs/protocol";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";

const HTTP_STATUS_TO_ERROR_CODE: Readonly<Record<number, ErrorCode>> = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  413: "PAYLOAD_TOO_LARGE",
  429: "RATE_LIMITED",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * Registers Fastify's global error and 404 handlers so every failed HTTP
 * response conforms to the canonical `@opengames-labs/protocol` error envelope
 * without leaking stack traces or internal secrets.
 */
export function registerErrorHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
    return reply.status(404).send(
      createErrorEnvelope({
        code: "NOT_FOUND",
        message: `Route ${request.method} ${request.url} not found.`,
        requestId: request.id,
      }),
    );
  });

  app.setErrorHandler(
    (error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) => {
      if (error instanceof OpenGamesError) {
        return reply.status(error.statusCode).send(error.toEnvelope(request.id));
      }

      if (hasZodFastifySchemaValidationErrors(error)) {
        return reply.status(400).send(
          createErrorEnvelope({
            code: "VALIDATION_ERROR",
            message: "Request validation failed.",
            requestId: request.id,
            details: {
              issues: error.validation.map((issue) => ({
                path: issue.instancePath,
                message: issue.message ?? "Invalid value",
              })),
            },
          }),
        );
      }

      const statusCode =
        "statusCode" in error && typeof error.statusCode === "number" && error.statusCode >= 400
          ? error.statusCode
          : 500;
      const code = HTTP_STATUS_TO_ERROR_CODE[statusCode] ?? "INTERNAL_ERROR";

      if (statusCode >= 500) {
        request.log.error({ err: error }, "Unhandled server error");
        return reply.status(statusCode).send(
          createErrorEnvelope({
            code,
            message: "An unexpected internal error occurred.",
            requestId: request.id,
          }),
        );
      }

      return reply.status(statusCode).send(
        createErrorEnvelope({
          code,
          message: error.message || "Request failed.",
          requestId: request.id,
        }),
      );
    },
  );
}
