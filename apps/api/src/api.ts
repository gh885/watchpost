import { api } from "@watchpost/contract"
import { databaseHealth } from "@watchpost/runtime/health"
import { Layer } from "effect"
import { HttpApiBuilder, HttpApiMiddleware, HttpApiSwagger } from "effect/http-api"

import { alertsHandlers } from "./alerts/handler.ts"
import { artifactsHandlers } from "./artifacts/handler.ts"
import { auditHandlers } from "./audit/handler.ts"
import { configHandlers } from "./config/handler.ts"
import { eventsHandlers } from "./events/handler.ts"
import { feedbackHandlers } from "./feedback/handler.ts"
import { issuesHandlers } from "./issues/handler.ts"
import { monitorsHandlers } from "./monitors/handler.ts"
import { projectsHandlers } from "./projects/handler.ts"
import { releasesHandlers } from "./releases/handler.ts"
import { tokensHandlers } from "./tokens/handler.ts"
import { tracesHandlers } from "./traces/handler.ts"
import { usageHandlers } from "./usage/handler.ts"

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handleAll(databaseHealth),
)

export const apiRoutes = (options?: { readonly exposeDocs?: boolean }) => {
  const exposeDocs = options?.exposeDocs ?? true
  const base = HttpApiBuilder.layer(api).pipe(
    Layer.provide([
      healthHandlers,
      artifactsHandlers,
      configHandlers,
      eventsHandlers,
      feedbackHandlers,
      issuesHandlers,
      projectsHandlers,
      tokensHandlers,
      usageHandlers,
      alertsHandlers,
      monitorsHandlers,
      releasesHandlers,
      tracesHandlers,
      auditHandlers,
    ]),
    Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: exposeDocs })),
  )
  return exposeDocs ? base.pipe(Layer.provide(HttpApiSwagger.layer(api))) : base
}
