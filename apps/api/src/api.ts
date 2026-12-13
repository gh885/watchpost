import { api } from "@watchpost/contract"
import { Effect, Layer } from "effect"
import { HttpApiBuilder, HttpApiMiddleware, HttpApiSwagger } from "effect/http-api"
import {
  createAlertRule,
  deleteAlertRule,
  listAlertDeliveries,
  listAlertHits,
  listAlertRules,
  retryAlertDelivery,
  updateAlertRule,
} from "./alerts/handler.ts"
import { getConfig } from "./config/handler.ts"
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
import { getOrganizationUsage, getUsage } from "./usage/handler.ts"

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
)

const configHandlers = HttpApiBuilder.group(api, "config", (handlers) =>
  handlers.handle("getConfig", getConfig),
)

const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  handlers
    .handle("listEvents", listEvents)
    .handle("getEvent", getEvent)
    .handle("getRawEvent", getRawEvent),
)

const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  handlers
    .handle("listIssues", listIssues)
    .handle("getIssueTagValues", getIssueTagValues)
    .handle("listIssueTags", listIssueTags)
    .handle("listIssueActivity", listIssueActivity)
    .handle("selectIssueEvent", selectIssueEvent)
    .handle("listSavedViews", listSavedViews)
    .handle("createSavedView", createSavedView)
    .handle("updateSavedView", updateSavedView)
    .handle("deleteSavedView", deleteSavedView)
    .handle("getIssue", getIssue)
    .handle("setIssueStatus", setIssueStatus)
    .handle("setIssuePriority", setIssuePriority)
    .handle("setIssueAssignee", setIssueAssignee)
    .handle("deleteIssue", deleteIssue)
    .handle("setIssuesStatus", setIssuesStatus)
    .handle("setIssuesPriority", setIssuesPriority),
)

const alertsHandlers = HttpApiBuilder.group(api, "alerts", (handlers) =>
  handlers
    .handle("listAlertRules", listAlertRules)
    .handle("createAlertRule", createAlertRule)
    .handle("updateAlertRule", updateAlertRule)
    .handle("deleteAlertRule", deleteAlertRule)
    .handle("listAlertHits", listAlertHits)
    .handle("listAlertDeliveries", listAlertDeliveries)
    .handle("retryAlertDelivery", retryAlertDelivery),
)

const projectsHandlers = HttpApiBuilder.group(api, "projects", (handlers) =>
  handlers
    .handle("listProjects", listProjects)
    .handle("createProject", createProject)
    .handle("updateProject", updateProject)
    .handle("deleteProject", deleteProject)
    .handle("listProjectKeys", listProjectKeys)
    .handle("createProjectKey", createProjectKey)
    .handle("updateProjectKey", updateProjectKey)
    .handle("deleteProjectKey", deleteProjectKey),
)

const tokensHandlers = HttpApiBuilder.group(api, "tokens", (handlers) =>
  handlers
    .handle("listTokens", listTokens)
    .handle("createToken", createToken)
    .handle("revokeToken", revokeToken),
)

const usageHandlers = HttpApiBuilder.group(api, "usage", (handlers) =>
  handlers.handle("getUsage", getUsage).handle("getOrganizationUsage", getOrganizationUsage),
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
    alertsHandlers,
  ]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
  Layer.provide(HttpApiSwagger.layer(api)),
)
