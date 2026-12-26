import { AlertStore, NotificationOutbox } from "@watchpost/alerts/service"
import { ArtifactStore } from "@watchpost/artifacts/service"
import { AttachmentStore, EventStore, UserFeedbackStore } from "@watchpost/eventstore/service"
import { IngestItemQueue, IngestQueue, OutcomeStore } from "@watchpost/inbox/service"
import { ActionLog, IssueStore } from "@watchpost/issues/service"
import {
  CronMonitorStore,
  MonitorNotificationOutbox,
  UptimeMonitorStore,
} from "@watchpost/monitors/service"
import { Database } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { TraceStore } from "@watchpost/traces/service"
import { DateTime, Duration, Effect, Layer, Stream } from "effect"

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

export const pruneExpired = Effect.fn("pruner.sweep")(function* (
  eventRetentionDays: number,
  inboxRetentionDays: number,
) {
  const store = yield* EventStore
  const attachmentStore = yield* AttachmentStore
  const feedbackStore = yield* UserFeedbackStore
  const inbox = yield* IngestQueue
  const itemInbox = yield* IngestItemQueue
  const outcomes = yield* OutcomeStore
  const artifacts = yield* ArtifactStore
  const releaseStore = yield* ReleaseStore
  const issueStore = yield* IssueStore
  const actionLog = yield* ActionLog
  const traces = yield* TraceStore
  const alerts = yield* AlertStore
  const outbox = yield* NotificationOutbox
  const cronMonitors = yield* CronMonitorStore
  const uptimeMonitors = yield* UptimeMonitorStore
  const monitorOutbox = yield* MonitorNotificationOutbox
  const database = yield* Database
  const now = yield* DateTime.now
  const eventBefore = DateTime.toDate(DateTime.subtract(now, { days: eventRetentionDays }))
  const removed = yield* store.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removed.events > 0 || removed.nodes > 0, "已清理过期事件", removed)
  const removedAttachments = yield* attachmentStore.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedAttachments > 0, "已清理过期附件", { removed: removedAttachments })
  const removedFeedback = yield* feedbackStore.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedFeedback > 0, "已清理过期用户反馈", { removed: removedFeedback })
  const removedSpans = yield* traces.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedSpans > 0, "已清理过期 Span", { removed: removedSpans })
  const removedIssueOccurrences = yield* issueStore.pruneOccurrences(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedIssueOccurrences > 0, "已清理过期性能问题记录", {
    removed: removedIssueOccurrences,
  })
  const removedOutcomes = yield* outcomes.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedOutcomes > 0, "已清理过期用量记录", { removed: removedOutcomes })
  const removedOccurrences = yield* actionLog.pruneOccurrences(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedOccurrences > 0, "已清理过期事件事实", { removed: removedOccurrences })
  const removedOutbox = yield* outbox.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedOutbox > 0, "已清理过期通知投递记录", { removed: removedOutbox })
  const removedAlertHits = yield* alerts.pruneHits(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedAlertHits > 0, "已清理过期告警命中记录", { removed: removedAlertHits })
  const removedCron = yield* cronMonitors.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(
    removedCron.checkIns > 0 || removedCron.incidents > 0,
    "已清理过期 Cron 记录",
    removedCron,
  )
  const removedUptime = yield* uptimeMonitors.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(
    removedUptime.checks > 0 || removedUptime.incidents > 0,
    "已清理过期 Uptime 记录",
    removedUptime,
  )
  const removedMonitorOutbox = yield* monitorOutbox.prune(eventBefore, SWEEP_BATCH_SIZE)
  yield* logIf(removedMonitorOutbox > 0, "已清理过期监控通知投递记录", {
    removed: removedMonitorOutbox,
  })
  const inboxCutoff = DateTime.toDate(DateTime.subtract(now, { days: inboxRetentionDays }))
  const removedInbox = yield* inbox.prune(inboxCutoff, SWEEP_BATCH_SIZE)
  const removedItemInbox = yield* itemInbox.prune(inboxCutoff, SWEEP_BATCH_SIZE)
  yield* logIf(
    removedInbox.error > 0 ||
      removedInbox.transaction > 0 ||
      removedInbox.dedup > 0 ||
      removedItemInbox > 0,
    "已清理过期 Inbox 与去重记录",
    { ...removedInbox, item: removedItemInbox },
  )
  const { totalReleases, totalIssueLinks } = yield* Stream.fromEffectRepeat(
    database.transaction(releaseStore.prune(eventBefore, RELEASE_PRUNE_BATCH_SIZE)),
  ).pipe(
    Stream.takeUntil((batch) => batch.releases < RELEASE_PRUNE_BATCH_SIZE),
    Stream.runFold(
      () => ({ totalReleases: 0, totalIssueLinks: 0 }),
      (total, batch) => ({
        totalReleases: total.totalReleases + batch.releases,
        totalIssueLinks: total.totalIssueLinks + batch.issueLinks,
      }),
    ),
  )
  yield* logIf(totalReleases > 0, "已清理过期 Release", {
    releases: totalReleases,
    issueLinks: totalIssueLinks,
  })
  const removedArtifacts = yield* artifacts.prune(DateTime.toDate(now))
  yield* logIf(
    removedArtifacts.bundles > 0 || removedArtifacts.chunks > 0,
    "已清理过期产物",
    removedArtifacts,
  )
  return {
    events: removed.events,
    nodes: removed.nodes,
    attachments: removedAttachments,
    feedback: removedFeedback,
    spans: removedSpans,
    issueOccurrences: removedIssueOccurrences,
    outcomes: removedOutcomes,
    actionOccurrences: removedOccurrences,
    outbox: removedOutbox,
    alertHits: removedAlertHits,
    cronCheckIns: removedCron.checkIns,
    cronIncidents: removedCron.incidents,
    uptimeChecks: removedUptime.checks,
    uptimeIncidents: removedUptime.incidents,
    monitorOutbox: removedMonitorOutbox,
    inbox: removedInbox.error + removedInbox.transaction + removedItemInbox,
    inboxDedup: removedInbox.dedup,
    releases: totalReleases,
    issueLinks: totalIssueLinks,
    artifacts: removedArtifacts,
  }
})

export const pruner = (eventRetentionDays: number, inboxRetentionDays: number) =>
  Layer.effectDiscard(
    periodicTask(
      SWEEP_INTERVAL,
      "清理过期数据失败",
      pruneExpired(eventRetentionDays, inboxRetentionDays),
    ),
  )
