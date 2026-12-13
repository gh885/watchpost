import { Effect } from "effect"
import { HttpMiddleware, HttpServerRequest, type HttpServerResponse } from "effect/http"

export const buildMiddleware =
  (maxDecompressedSize: bigint) =>
  <E, R>(app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
    app.pipe(
      HttpMiddleware.decompression(),
      HttpMiddleware.cors({ exposedHeaders: ["x-sentry-rate-limits", "retry-after"] }),
      Effect.provideService(HttpServerRequest.MaxBodySize, maxDecompressedSize),
    )
