import { HttpApi, HttpApiMiddleware } from "effect/http-api"
import { configGroup } from "./config.ts"
import { eventsGroup } from "./events.ts"
import { healthGroup } from "./health.ts"
import { issuesGroup } from "./issues.ts"

export const api = HttpApi.make("api")
  .add(healthGroup)
  .add(configGroup)
  .add(eventsGroup)
  .add(issuesGroup)
  .middleware(HttpApiMiddleware.ProblemDetails)
