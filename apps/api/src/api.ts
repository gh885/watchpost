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
import {
  deleteArtifactBundle,
  getArtifactBundle,
  listArtifactBundles,
} from "./artifacts/handler.ts"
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
  listSavedViews,
  selectIssueEvent,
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
import {
  getRelease,
  listIssueReleases,
  listReleaseCommits,
  listReleaseDeploys,
  listReleaseFiles,
  listReleases,
  updateRelease,
} from "./releases/handler.ts"
import { createToken, listTokens, revokeToken } from "./tokens/handler.ts"
import { getOrganizationUsage, getUsage } from "./usage/handler.ts"

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
)

const artifactsHandlers = HttpApiBuilder.group(api, "artifacts", (handlers) =>
  handlers.handleAll({ listArtifactBundles, getArtifactBundle, deleteArtifactBundle }),
)

const configHandlers = HttpApiBuilder.group(api, "config", (handlers) =>
  handlers.handleAll({ getConfig }),
)

const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  handlers.handleAll({ listEvents, getEvent, getRawEvent }),
)

const issuesHandlers = HttpApiBuilder.group(api, "issues", (handlers) =>
  handlers.handleAll({
    listIssues,
    getIssueTagValues,
    listIssueTags,
    listIssueActivity,
    selectIssueEvent,
    listSavedViews,
    createSavedView,
    updateSavedView,
    deleteSavedView,
    getIssue,
    setIssueStatus,
    setIssuePriority,
    setIssueAssignee,
    deleteIssue,
    setIssuesStatus,
    setIssuesPriority,
  }),
)

const alertsHandlers = HttpApiBuilder.group(api, "alerts", (handlers) =>
  handlers.handleAll({
    listAlertRules,
    createAlertRule,
    updateAlertRule,
    deleteAlertRule,
    listAlertHits,
    listAlertDeliveries,
    retryAlertDelivery,
  }),
)

const projectsHandlers = HttpApiBuilder.group(api, "projects", (handlers) =>
  handlers.handleAll({
    listProjects,
    createProject,
    updateProject,
    deleteProject,
    listProjectKeys,
    createProjectKey,
    updateProjectKey,
    deleteProjectKey,
  }),
)

const tokensHandlers = HttpApiBuilder.group(api, "tokens", (handlers) =>
  handlers.handleAll({ listTokens, createToken, revokeToken }),
)

const releasesHandlers = HttpApiBuilder.group(api, "releases", (handlers) =>
  handlers.handleAll({
    listReleases,
    getRelease,
    updateRelease,
    listReleaseCommits,
    listReleaseFiles,
    listReleaseDeploys,
    listIssueReleases,
  }),
)

const usageHandlers = HttpApiBuilder.group(api, "usage", (handlers) =>
  handlers.handleAll({ getUsage, getOrganizationUsage }),
)

export const apiRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide([
    healthHandlers,
    artifactsHandlers,
    configHandlers,
    eventsHandlers,
    issuesHandlers,
    projectsHandlers,
    tokensHandlers,
    usageHandlers,
    alertsHandlers,
    releasesHandlers,
  ]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
  Layer.provide(HttpApiSwagger.layer(api)),
)
