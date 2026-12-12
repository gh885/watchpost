import { api, type Failure, toProblem } from "@watchpost/contract"
import { Effect, Layer } from "effect"
import { HttpApiBuilder, HttpApiMiddleware, HttpApiSwagger } from "effect/http-api"
import { getConfig } from "./auth-providers.ts"
import { getEvent, getRawEvent, listEvents } from "./events/handler.ts"
import {
  createSavedView,
  deleteIssue,
  deleteSavedView,
  getIssue,
  getIssueTagValues,
  listIssueTags,
  listIssueActivity,
  listIssues,
  selectIssueEvent,
  listSavedViews,
  setIssueAssignee,
  setIssuePriority,
  setIssuesPriority,
  setIssuesStatus,
  setIssueStatus,
  updateSavedView,
} from "./issues/handler.ts"
import {
  createProject,
  createProjectKey,
  deleteProject,
  deleteProjectKey,
  listProjectKeys,
  listProjects,
  updateProject,
  updateProjectKey,
} from "./projects/handler.ts"
import { createToken, listTokens, revokeToken } from "./tokens/handler.ts"
import { getUsage } from "./usage/handler.ts"

const handled =
  <Args, A, E extends Failure, R>(handler: (args: Args) => Effect.Effect<A, E, R>) =>
  (args: Args) =>
    handler(args).pipe(Effect.mapError((reason) => toProblem<E["code"]>(reason)))

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
)

const configHandlers = HttpApiBuilder.group(api, "config", (handlers) =>
  handlers.handle("getConfig", getConfig),
)

const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  handlers
    .handle("listEvents", handled(listEvents))
    .handle("getEvent", handled(getEvent))
    .handle("getRawEvent", handled(getRawEvent)),
)

const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  handlers
    .handle("listIssues", handled(listIssues))
    .handle("getIssueTagValues", handled(getIssueTagValues))
    .handle("listIssueTags", handled(listIssueTags))
    .handle("listIssueActivity", handled(listIssueActivity))
    .handle("selectIssueEvent", handled(selectIssueEvent))
    .handle("listSavedViews", handled(listSavedViews))
    .handle("createSavedView", handled(createSavedView))
    .handle("updateSavedView", handled(updateSavedView))
    .handle("deleteSavedView", handled(deleteSavedView))
    .handle("getIssue", handled(getIssue))
    .handle("setIssueStatus", handled(setIssueStatus))
    .handle("setIssuePriority", handled(setIssuePriority))
    .handle("setIssueAssignee", handled(setIssueAssignee))
    .handle("deleteIssue", handled(deleteIssue))
    .handle("setIssuesStatus", handled(setIssuesStatus))
    .handle("setIssuesPriority", handled(setIssuesPriority)),
)

const projectsHandlers = HttpApiBuilder.group(api, "projects", (handlers) =>
  handlers
    .handle("listProjects", handled(listProjects))
    .handle("createProject", handled(createProject))
    .handle("updateProject", handled(updateProject))
    .handle("deleteProject", handled(deleteProject))
    .handle("listProjectKeys", handled(listProjectKeys))
    .handle("createProjectKey", handled(createProjectKey))
    .handle("updateProjectKey", handled(updateProjectKey))
    .handle("deleteProjectKey", handled(deleteProjectKey)),
)

const tokensHandlers = HttpApiBuilder.group(api, "tokens", (handlers) =>
  handlers
    .handle("listTokens", handled(listTokens))
    .handle("createToken", handled(createToken))
    .handle("revokeToken", handled(revokeToken)),
)

const usageHandlers = HttpApiBuilder.group(api, "usage", (handlers) =>
  handlers.handle("getUsage", handled(getUsage)),
)

export const apiRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide([
    healthHandlers,
    configHandlers,
    eventsHandlers,
    issuesHandlers,
    projectsHandlers,
    tokensHandlers,
    usageHandlers,
  ]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
  Layer.provide(HttpApiSwagger.layer(api)),
)
