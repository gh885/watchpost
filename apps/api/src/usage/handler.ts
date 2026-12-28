import { api, type EventFilterQuery } from "@watchpost/contract"
import type { UsageGroupBy } from "@watchpost/inbox"
import { OutcomeStore } from "@watchpost/inbox/service"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Duration, Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { readableOrganizationProjects } from "../auth/access.ts"
import { requireProject } from "../auth/scopes.ts"
import { sessionOf } from "../auth/session.ts"

const DEFAULT_RANGE_SECONDS = Duration.toSeconds(Duration.days(1))
const BUCKET_SECONDS = Duration.toSeconds(Duration.hours(1))
const GROUP_BY_DEFAULT: readonly UsageGroupBy[] = ["outcome"]

const usageRange = Effect.fnUntraced(function* (query: Pick<EventFilterQuery, "start" | "end">) {
  const now = yield* nowEpochSeconds
  const end = query.end ?? now
  return { start: query.start ?? end - DEFAULT_RANGE_SECONDS, end }
})

export const usageHandlers = HttpApiBuilder.group(api, "usage", (handlers) =>
  Effect.gen(function* () {
    const outcomes = yield* OutcomeStore
    const projects = yield* ProjectStore

    return handlers.handleAll({
      getUsage: Effect.fn("usage.project")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const range = yield* usageRange(query)
        const category = Option.fromUndefinedOr(query.category)
        const buckets = yield* outcomes.usage(projectId, {
          ...range,
          bucketSeconds: BUCKET_SECONDS,
          category,
        })
        const config = yield* projects.config(projectId)
        const eventQuota = Option.flatMap(config, (value) => value.eventQuotaPerHour)
        const transactionQuota = Option.flatMap(config, (value) => value.transactionQuotaPerHour)
        return {
          buckets,
          quota: Option.contains(category, "transaction") ? transactionQuota : eventQuota,
          transactionQuota,
        }
      }),
      getOrganizationUsage: Effect.fn("usage.organization")(function* ({ params, query }) {
        const session = yield* sessionOf()
        const { projects: visible } = yield* readableOrganizationProjects(
          params.organizationId,
          session.userId,
        )
        const readable = visible.map((project) => project.projectId)
        const wanted = query.projectIds
        const projectIds =
          wanted === undefined ? readable : readable.filter((id) => wanted.includes(id))
        const range = yield* usageRange(query)
        return yield* outcomes.series({
          projectIds,
          ...range,
          intervalSeconds: query.intervalSeconds ?? BUCKET_SECONDS,
          groupBy: query.groupBy ?? GROUP_BY_DEFAULT,
          categories: query.category ?? [],
        })
      }),
    })
  }),
)
