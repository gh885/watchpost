import { healthGroup } from "@watchpost/contract"
import { databaseHealth } from "@watchpost/runtime/health"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import { httpServeOptions, requestIdMiddleware } from "@watchpost/runtime/runtime"
import { Layer } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiMiddleware } from "effect/http-api"

const api = HttpApi.make("worker").add(healthGroup).middleware(HttpApiMiddleware.ProblemDetails)

const healthRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide(
    HttpApiBuilder.group(api, "health", (handlers) => handlers.handleAll(databaseHealth)),
  ),
  Layer.provide(HttpApiMiddleware.layerProblemDetails()),
)

export const workerHealthLayer = HttpRouter.serve(
  healthRoutes,
  httpServeOptions({
    middleware: (app) => app.pipe(requestIdMiddleware),
  }),
).pipe(Layer.provide(problemErrorReporter))
