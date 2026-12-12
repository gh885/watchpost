import { CurrentProject, type GetUsageArgs, toProblem } from "@watchpost/contract"
import { OutcomeStore } from "@watchpost/inbox"
import { ProjectStore } from "@watchpost/projects"
import { DateTime, Effect, Option } from "effect"
import { requireScope } from "../scopes.ts"

const DEFAULT_RANGE_SECONDS = 86_400

const BUCKET_SECONDS = 3600

export const getUsage = Effect.fn("api.getUsage")(function* ({ query }: GetUsageArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const outcomes = yield* OutcomeStore
  const projects = yield* ProjectStore
  const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const end = query.end ?? now
  const start = query.start ?? end - DEFAULT_RANGE_SECONDS
  const buckets = yield* outcomes
    .usage(projectId, { start, end, bucketSeconds: BUCKET_SECONDS })
    .pipe(Effect.mapError(toProblem))
  const config = yield* projects.config(projectId).pipe(Effect.mapError(toProblem))
  return { buckets, quota: Option.flatMap(config, (value) => value.eventQuotaPerHour) }
})
