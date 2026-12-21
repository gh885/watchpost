import { ArtifactStore } from "@watchpost/artifacts/service"
import { EventStore } from "@watchpost/eventstore/service"
import { IngestQueue, OutcomeStore } from "@watchpost/inbox/service"
import { ActionLog, IssueStore } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { TraceStore } from "@watchpost/traces/service"
import { DateTime, Duration, Effect, Layer } from "effect"

import { periodicTask } from "./polling.ts"

const SWEEP_INTERVAL = Duration.hours(1)
const SNOOZE_SWEEP_INTERVAL = Duration.seconds(30)
const SWEEP_BATCH_SIZE = 1000
const RELEASE_PRUNE_BATCH_SIZE = 500

const logIf = (condition: boolean, message: string, data: Record<string, unknown>) =>
  condition ? Effect.logInfo(message, data) : Effect.void

export const snoozeExpiry = Layer.effectDiscard(
  Effect.gen(function* () {
    const issueStore = yield* IssueStore
    const database = yield* Database
    yield* periodicTask(
      SNOOZE_SWEEP_INTERVAL,
      "清理到期归档失败",
      Effect.gen(function* () {
        const now = yield* nowEpochSeconds
        const expired = yield* database.transaction(issueStore.expireSnoozes(now))
        if (expired > 0) yield* Effect.logInfo("已自动取消归档到期 Issue", { expired })
      }),
    )
  }),
)

export const pruner = (eventRetentionDays: number, inboxRetentionDays: number) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const store = yield* EventStore
      const inbox = yield* IngestQueue
      const outcomes = yield* OutcomeStore
      const artifacts = yield* ArtifactStore
      const releaseStore = yield* ReleaseStore
      const issueStore = yield* IssueStore
      const actionLog = yield* ActionLog
      const traces = yield* TraceStore
      yield* periodicTask(
        SWEEP_INTERVAL,
        "清理过期数据失败",
        Effect.gen(function* () {
          const now = yield* DateTime.now
          const eventBefore = DateTime.toDate(DateTime.subtract(now, { days: eventRetentionDays }))
          const removed = yield* store.prune(eventBefore, SWEEP_BATCH_SIZE)
          yield* logIf(removed.events > 0 || removed.nodes > 0, "已清理过期事件", removed)
          const removedSpans = yield* traces.prune(eventBefore, SWEEP_BATCH_SIZE)
          yield* logIf(removedSpans > 0, "已清理过期 Span", { removed: removedSpans })
          const removedIssueOccurrences = yield* issueStore.pruneOccurrences(
            eventBefore,
            SWEEP_BATCH_SIZE,
          )
          yield* logIf(removedIssueOccurrences > 0, "已清理过期性能问题记录", {
            removed: removedIssueOccurrences,
          })
          const removedOutcomes = yield* outcomes.prune(eventBefore)
          yield* logIf(removedOutcomes > 0, "已清理过期用量记录", { removed: removedOutcomes })
          const removedOccurrences = yield* actionLog.pruneOccurrences(eventBefore)
          yield* logIf(removedOccurrences > 0, "已清理过期事件事实", {
            removed: removedOccurrences,
          })
          const removedInbox = yield* inbox.prune(
            DateTime.toDate(DateTime.subtract(now, { days: inboxRetentionDays })),
          )
          yield* logIf(removedInbox > 0, "已清理过期 Inbox 记录", { removed: removedInbox })
          const removedReleases = yield* releaseStore.prune(eventBefore, RELEASE_PRUNE_BATCH_SIZE)
          if (removedReleases.length > 0) {
            const issueLinks = yield* issueStore.forgetReleases(removedReleases)
            yield* Effect.logInfo("已清理过期 Release", {
              releases: removedReleases.length,
              issueLinks,
            })
          }
          const removedArtifacts = yield* artifacts.prune(DateTime.toDate(now))
          yield* logIf(
            removedArtifacts.bundles > 0 || removedArtifacts.chunks > 0,
            "已清理过期产物",
            removedArtifacts,
          )
        }),
      )
    }),
  )
