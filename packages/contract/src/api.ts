import { HttpApi, HttpApiMiddleware, OpenApi } from "effect/http-api"

import { alertsGroup } from "./groups/alerts.ts"
import { artifactsGroup } from "./groups/artifacts.ts"
import { auditGroup } from "./groups/audit.ts"
import { configGroup } from "./groups/config.ts"
import { eventsGroup } from "./groups/events.ts"
import { feedbackGroup } from "./groups/feedback.ts"
import { healthGroup } from "./groups/health.ts"
import { issuesGroup } from "./groups/issues.ts"
import { monitorsGroup } from "./groups/monitors.ts"
import { projectsGroup } from "./groups/projects.ts"
import { releasesGroup } from "./groups/releases.ts"
import { tokensGroup } from "./groups/tokens.ts"
import { tracesGroup } from "./groups/traces.ts"
import { usageGroup } from "./groups/usage.ts"

export const api = HttpApi.make("api")
  .add(healthGroup)
  .add(configGroup)
  .add(eventsGroup)
  .add(feedbackGroup)
  .add(issuesGroup)
  .add(projectsGroup)
  .add(tokensGroup)
  .add(usageGroup)
  .add(alertsGroup)
  .add(monitorsGroup)
  .add(artifactsGroup)
  .add(releasesGroup)
  .add(tracesGroup)
  .add(auditGroup)
  .middleware(HttpApiMiddleware.ProblemDetails)
  .annotate(OpenApi.Title, "Watchpost API")
  .annotate(OpenApi.Description, "Watchpost 控制台与 SDK 使用的 HTTP API")
