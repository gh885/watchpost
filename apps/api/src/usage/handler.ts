import { CurrentProject, type GetUsageArgs } from "@watchpost/contract"
import { OutcomeStore } from "@watchpost/inbox"
import { UnavailableError } from "@watchpost/model"
import { ProjectStore } from "@watchpost/projects"
import { DateTime, Effect, Option } from "effect"
import { requireScope } from "../scopes.ts"
import { handed } from "../handlers.ts"

const DEFAULT_RANGE_SECONDS = 86_400

const BUCKET_SECONDS = 3600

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
