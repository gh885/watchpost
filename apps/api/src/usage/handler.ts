import {
  CurrentProject,
  type GetOrganizationUsageArgs,
  type GetUsageArgs,
} from "@watchpost/contract"
import { Identity, MembershipStore, orgRoles } from "@watchpost/identity"
import { OutcomeStore } from "@watchpost/inbox"
import {
  DeniedError,
  UnavailableError,
  UnauthenticatedError,
  type UsageGroupBy,
} from "@watchpost/model"
import { ProjectStore, type OrganizationId, type ProjectId } from "@watchpost/projects"
import { DateTime, Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"
import { requireScope } from "../scopes.ts"
import { handed } from "../handlers.ts"

const DEFAULT_RANGE_SECONDS = 86_400

const BUCKET_SECONDS = 3600

const GROUP_BY_DEFAULT: readonly UsageGroupBy[] = ["outcome"]

const sessionOf = Effect.fn("api.usageSession")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(new Headers(request.headers))
  if (Option.isNone(session)) return yield* new UnauthenticatedError()
  return session.value
})

const readableProjects = Effect.fn("api.readableProjects")(function* (
  organizationId: OrganizationId,
  userId: string,
) {
  const memberships = yield* MembershipStore
  const store = yield* ProjectStore
  const role = yield* memberships.role(organizationId, userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  if (role.value === "billing") return [] as readonly ProjectId[]
  if (!orgRoles[role.value].statements.issue.includes("read")) return [] as readonly ProjectId[]
  const projects = yield* store.list(organizationId)
  if (role.value === "owner" || role.value === "manager") {
    return projects.map((project) => project.projectId)
  }
  const memberTeams = yield* memberships.teams(userId, [
    ...new Set(projects.flatMap((project) => project.teamIds)),
  ])
  return projects
    .filter((project) => project.teamIds.some((teamId) => memberTeams.has(teamId)))
    .map((project) => project.projectId)
})

export const getUsage = handed(
  Effect.fn("api.getUsage")(function* ({ query }: GetUsageArgs) {
    yield* requireScope("event:read")
    const projectId = yield* CurrentProject
    const outcomes = yield* OutcomeStore
    const projects = yield* ProjectStore
    const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
    const end = query.end ?? now
    const start = query.start ?? end - DEFAULT_RANGE_SECONDS
    const buckets = yield* outcomes
      .usage(projectId, { start, end, bucketSeconds: BUCKET_SECONDS })
      .pipe(
        Effect.catchTag("LeaseLostError", (failure) =>
          Effect.fail(
            new UnavailableError({
              reason: "LeaseLost",
              ...(failure.detail === undefined ? {} : { detail: failure.detail }),
            }),
          ),
        ),
      )
    const config = yield* projects.config(projectId)
    return { buckets, quota: Option.flatMap(config, (value) => value.eventQuotaPerHour) }
  }),
)

export const getOrganizationUsage = handed(
  Effect.fn("api.getOrganizationUsage")(function* ({ params, query }: GetOrganizationUsageArgs) {
    const session = yield* sessionOf()
    const outcomes = yield* OutcomeStore
    const readable = yield* readableProjects(params.organizationId, session.userId)
    const selected =
      query.projectIds === undefined
        ? readable
        : readable.filter((projectId) => query.projectIds?.includes(projectId) === true)
    const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
    const end = query.end ?? now
    const start = query.start ?? end - DEFAULT_RANGE_SECONDS
    return yield* outcomes
      .series({
        projectIds: selected,
        start,
        end,
        intervalSeconds: query.intervalSeconds ?? BUCKET_SECONDS,
        groupBy: query.groupBy ?? GROUP_BY_DEFAULT,
      })
      .pipe(
        Effect.catchTag("LeaseLostError", (failure) =>
          Effect.fail(
            new UnavailableError({
              reason: "LeaseLost",
              ...(failure.detail === undefined ? {} : { detail: failure.detail }),
            }),
          ),
        ),
      )
  }),
)
