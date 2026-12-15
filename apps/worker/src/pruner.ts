import { ArtifactStore } from "@watchpost/artifacts/service"
import { EventStore } from "@watchpost/eventstore/service"
import { IngestQueue, OutcomeStore } from "@watchpost/inbox/service"
import { IssueStore } from "@watchpost/issues/service"
import { ReleaseStore } from "@watchpost/releases/service"
import { DateTime, Duration, Effect, Layer, Schedule } from "effect"

const MILLIS_PER_DAY = 86_400_000

const SWEEP_INTERVAL = Duration.hours(1)

const SWEEP_BATCH_SIZE = 1000

const RELEASE_PRUNE_BATCH_SIZE = 500

export const pruner = (eventRetentionDays: number, inboxRetentionDays: number) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const store = yield* EventStore
      const inbox = yield* IngestQueue
      const outcomes = yield* OutcomeStore
      const artifacts = yield* ArtifactStore
      const releaseStore = yield* ReleaseStore
      const issueStore = yield* IssueStore
      const sweep = Effect.gen(function* () {
        const now = DateTime.toEpochMillis(yield* DateTime.now)
        const eventBefore = DateTime.toDate(
          DateTime.makeUnsafe(now - eventRetentionDays * MILLIS_PER_DAY),
        )
        const inboxBefore = DateTime.toDate(
          DateTime.makeUnsafe(now - inboxRetentionDays * MILLIS_PER_DAY),
        )
        const removed = yield* store.prune(eventBefore, SWEEP_BATCH_SIZE)
        if (removed.events > 0 || removed.nodes > 0)
          yield* Effect.logInfo("已清理过期事件", { events: removed.events, nodes: removed.nodes })
        const removedOutcomes = yield* outcomes.prune(eventBefore)
        if (removedOutcomes > 0)
          yield* Effect.logInfo("已清理过期用量记录", { removed: removedOutcomes })
        const removedInbox = yield* inbox.prune(inboxBefore)
        if (removedInbox > 0)
          yield* Effect.logInfo("已清理过期 Inbox 记录", { removed: removedInbox })
        const removedReleases = yield* releaseStore.prune(eventBefore, RELEASE_PRUNE_BATCH_SIZE)
        if (removedReleases.length > 0) {
          const removedRows = yield* issueStore.forgetReleases(removedReleases)
          yield* Effect.logInfo("已清理过期 Release", {
            releases: removedReleases.length,
            issueLinks: removedRows,
          })
        }
        const removedArtifacts = yield* artifacts.prune(DateTime.toDate(DateTime.makeUnsafe(now)))
        if (removedArtifacts.bundles > 0 || removedArtifacts.chunks > 0)
          yield* Effect.logInfo("已清理过期产物", {
            bundles: removedArtifacts.bundles,
            chunks: removedArtifacts.chunks,
          })
      })
      yield* sweep.pipe(
        Effect.catchCause((cause) => Effect.logWarning("清理过期数据失败", cause)),
        Effect.repeat(Schedule.spaced(SWEEP_INTERVAL)),
        Effect.forkScoped,
      )
    }),
  )
