import { faker } from "@faker-js/faker"
import type { AlertAction } from "@watchpost/alerts"
import {
  DEFAULT_MONITOR_ENVIRONMENT,
  type CronMonitor,
  type UptimeFailureReason,
  type UptimeMonitor,
  type UpdateCronMonitorInput,
  type UpdateUptimeMonitorInput,
} from "@watchpost/monitors"
import {
  CronMonitorStore,
  UptimeMonitorStore,
  type RecordUptimeCheckInput,
} from "@watchpost/monitors/db"
import { Database } from "@watchpost/postgres"
import { DateTime, Effect, Option } from "effect"

import {
  DEMO_ONCALL_EMAIL,
  DEMO_RELEASES,
  DEMO_WEBHOOK_URL,
  type DemoProject,
} from "../scenario.ts"
import type { DemoProjectSeed } from "./events.ts"

export type DemoMonitorSeed = {
  readonly cron: number
  readonly uptime: number
  readonly checkIns: number
  readonly incidents: number
}

type CronProfile = Pick<UpdateCronMonitorInput, "name" | "slug"> & {
  readonly intervalMinutes: number
}

type UptimeProfile = Pick<UpdateUptimeMonitorInput, "name" | "url">

const CRON_PROFILES: Record<DemoProject["kind"], readonly [CronProfile, CronProfile]> = {
  web: [
    { name: "Catalog cache warmup", slug: "catalog-cache-warmup", intervalMinutes: 15 },
    { name: "Cart cleanup", slug: "cart-cleanup", intervalMinutes: 30 },
  ],
  api: [
    { name: "Payment reconciliation", slug: "payment-reconciliation", intervalMinutes: 15 },
    { name: "Order export", slug: "order-export", intervalMinutes: 30 },
  ],
  worker: [
    { name: "Invoice batch", slug: "invoice-batch", intervalMinutes: 15 },
    { name: "Report export", slug: "report-export", intervalMinutes: 30 },
  ],
}

const UPTIME_PROFILES: Record<DemoProject["kind"], readonly [UptimeProfile, UptimeProfile]> = {
  web: [
    { name: "Storefront health", url: "https://shop.example.com/health" },
    { name: "Checkout availability", url: "https://shop.example.com/checkout/health" },
  ],
  api: [
    { name: "API health", url: "https://api.example.com/health" },
    { name: "Order service health", url: "https://api.example.com/v1/orders/health" },
  ],
  worker: [
    { name: "Worker readiness", url: "https://worker.example.com/health" },
    { name: "Ledger consumer health", url: "https://worker.example.com/internal/ledger/health" },
  ],
}

const CRON_CONFIG = {
  timezone: "UTC",
  checkin_margin: 5,
  max_runtime: 10,
} as const

const UPTIME_MONITOR_CONFIG = {
  method: "GET",
  headers: [],
  body: Option.none(),
  interval_seconds: 300,
  timeout_ms: 5_000,
  expected_status: Option.some(200),
  body_contains: Option.none(),
  follow_redirects: true,
  environment: DEFAULT_MONITOR_ENVIRONMENT,
  status: "active",
  is_muted: false,
  downtime_threshold: 2,
  recovery_threshold: 2,
} as const

const cronActions = (to: string): readonly AlertAction[] => [{ type: "email", to }]

const incidentActions: readonly AlertAction[] = [
  { type: "email", to: DEMO_ONCALL_EMAIL },
  { type: "webhook", url: DEMO_WEBHOOK_URL },
]

const cronCheck = (
  seed: DemoProjectSeed,
  monitor: CronMonitor,
  status: "ok" | "error",
  receivedAt: number,
) => ({
  projectId: seed.projectId,
  monitorSlug: monitor.slug,
  checkInId: Option.none(),
  useLatest: false,
  status,
  environment: Option.some(DEFAULT_MONITOR_ENVIRONMENT),
  durationMs: Option.some(
    status === "ok"
      ? faker.number.int({ min: 800, max: 9_000 })
      : faker.number.int({ min: 5_000, max: 24_000 }),
  ),
  release: Option.some(DEMO_RELEASES[0]),
  traceId: Option.none(),
  monitorConfig: Option.none(),
  receivedAt,
})

type HistoricalCheck = Omit<RecordUptimeCheckInput, "token">

const uptimeSuccess = (monitor: UptimeMonitor, checkedAt: number): HistoricalCheck => ({
  monitorId: monitor.id,
  status: "success",
  reason: Option.none(),
  httpStatusCode: Option.some(200),
  durationMs: faker.number.int({ min: 80, max: 650 }),
  errorMessage: Option.none(),
  checkedAt,
})

const uptimeFailure = (
  monitor: UptimeMonitor,
  checkedAt: number,
  reason: UptimeFailureReason,
  statusCode: number | undefined,
  message: string,
): HistoricalCheck => ({
  monitorId: monitor.id,
  status: "failure",
  reason: Option.some(reason),
  httpStatusCode: Option.fromUndefinedOr(statusCode),
  durationMs: faker.number.int({ min: 1_000, max: 5_500 }),
  errorMessage: Option.some(message),
  checkedAt,
})

const seedCronMonitors = Effect.fn("demo.seedCronMonitors")(function* (
  seed: DemoProjectSeed,
  historyCount: number,
  now: number,
) {
  const store = yield* CronMonitorStore
  const database = yield* Database
  const [openProfile, resolvedProfile] = CRON_PROFILES[seed.project.kind]

  const openMonitor = yield* store.create(seed.projectId, {
    name: openProfile.name,
    slug: openProfile.slug,
    status: "active",
    is_muted: false,
    config: {
      ...CRON_CONFIG,
      schedule: { type: "interval", value: openProfile.intervalMinutes, unit: "minute" },
      failure_issue_threshold: 1,
      recovery_threshold: 1,
    },
    alert_actions: cronActions(DEMO_ONCALL_EMAIL),
  })

  const openStatuses: readonly ("ok" | "error")[] = [
    ...Array.from({ length: historyCount }, () => "ok" as const),
    "error",
  ]
  const openInterval = openProfile.intervalMinutes * 60
  const openStart = now - openStatuses.length * openInterval - 120

  const recordChecks = Effect.fn("demo.recordCronChecks")(function* (
    monitor: CronMonitor,
    statuses: readonly ("ok" | "error")[],
    start: number,
    interval: number,
  ) {
    yield* database.transaction(
      Effect.gen(function* () {
        for (const [index, status] of statuses.entries()) {
          const result = yield* store.recordCheckIn(
            cronCheck(seed, monitor, status, start + (index + 1) * interval),
          )
          if (result.outcome !== "accepted") {
            return yield* Effect.die(new Error(`Cron 演示签到被忽略: ${result.reason}`))
          }
        }
        return undefined
      }),
    )
  })

  yield* recordChecks(openMonitor, openStatuses, openStart, openInterval)

  const resolvedMonitor = yield* store.create(seed.projectId, {
    name: resolvedProfile.name,
    slug: resolvedProfile.slug,
    status: "active",
    is_muted: false,
    config: {
      ...CRON_CONFIG,
      schedule: { type: "interval", value: resolvedProfile.intervalMinutes, unit: "minute" },
      failure_issue_threshold: 2,
      recovery_threshold: 2,
    },
    alert_actions: incidentActions,
  })

  const resolvedStatuses: readonly ("ok" | "error")[] = [
    ...Array.from({ length: historyCount }, () => "ok" as const),
    "error",
    "error",
    "ok",
    "ok",
  ]
  const resolvedInterval = resolvedProfile.intervalMinutes * 60
  const resolvedStart = now - resolvedStatuses.length * resolvedInterval - 120
  yield* recordChecks(resolvedMonitor, resolvedStatuses, resolvedStart, resolvedInterval)

  return {
    monitors: 2,
    checkIns: openStatuses.length + resolvedStatuses.length,
    incidents: 2,
  }
})

const seedUptimeMonitors = Effect.fn("demo.seedUptimeMonitors")(function* (
  seed: DemoProjectSeed,
  historyCount: number,
  now: number,
  leaveOpenIncident: boolean,
) {
  const store = yield* UptimeMonitorStore
  const recordHistory = Effect.fnUntraced(function* (check: HistoricalCheck) {
    const [lease] = yield* store.claim({ kind: "backfill", monitorId: check.monitorId })
    if (
      lease === undefined ||
      !(yield* store.recordCheckResult({ ...check, token: lease.token }))
    ) {
      return yield* Effect.die(new Error(`Uptime 演示拨测未取得有效租约: ${check.monitorId}`))
    }
    return undefined
  })
  const [healthyProfile, incidentProfile] = UPTIME_PROFILES[seed.project.kind]
  const interval = UPTIME_MONITOR_CONFIG.interval_seconds

  const healthy = yield* store.create(seed.projectId, {
    ...UPTIME_MONITOR_CONFIG,
    name: healthyProfile.name,
    url: healthyProfile.url,
    alert_actions: [],
  })

  const healthyChecks: readonly HistoricalCheck[] = Array.from(
    { length: historyCount },
    (_, index) => {
      const checkedAt = now - (historyCount - index) * interval - 60
      return uptimeSuccess(healthy, checkedAt)
    },
  )
  yield* Effect.forEach(healthyChecks, recordHistory, {
    concurrency: 1,
    discard: true,
  })

  const incident = yield* store.create(seed.projectId, {
    ...UPTIME_MONITOR_CONFIG,
    name: incidentProfile.name,
    url: incidentProfile.url,
    alert_actions: incidentActions,
  })

  const failureCount = 2
  const recoveryCount = leaveOpenIncident ? 0 : 2
  const statuses: readonly ("success" | "failure")[] = [
    ...Array.from({ length: historyCount }, () => "success" as const),
    ...Array.from({ length: failureCount }, () => "failure" as const),
    ...Array.from({ length: recoveryCount }, () => "success" as const),
  ]
  const start = now - statuses.length * interval - 60
  const checks: readonly HistoricalCheck[] = statuses.map((status, index) => {
    const checkedAt = start + (index + 1) * interval
    if (status === "success") return uptimeSuccess(incident, checkedAt)
    if (leaveOpenIncident && index >= statuses.length - failureCount) {
      return uptimeFailure(
        incident,
        checkedAt,
        "timeout",
        undefined,
        "Upstream request timed out after 5000ms",
      )
    }
    return uptimeFailure(
      incident,
      checkedAt,
      "status_mismatch",
      503,
      "Upstream returned 503 Service Unavailable",
    )
  })
  yield* Effect.forEach(checks, recordHistory, {
    concurrency: 1,
    discard: true,
  })

  return {
    monitors: 2,
    checkIns: healthyChecks.length + checks.length,
    incidents: 1,
  }
})

export const seedMonitors = Effect.fn("demo.seedMonitors")(function* (
  projectSeeds: readonly DemoProjectSeed[],
  historyCount: number,
) {
  const now = yield* Effect.map(DateTime.now, DateTime.toEpochSeconds)
  let cronMonitors = 0
  let uptimeMonitors = 0
  let checkIns = 0
  let incidents = 0

  for (const [index, seed] of projectSeeds.entries()) {
    const cron = yield* seedCronMonitors(seed, historyCount, now)
    cronMonitors += cron.monitors
    checkIns += cron.checkIns
    incidents += cron.incidents

    const uptime = yield* seedUptimeMonitors(
      seed,
      historyCount,
      now,
      index === projectSeeds.length - 1,
    )
    uptimeMonitors += uptime.monitors
    checkIns += uptime.checkIns
    incidents += uptime.incidents
  }

  return {
    cron: cronMonitors,
    uptime: uptimeMonitors,
    checkIns,
    incidents,
  } satisfies DemoMonitorSeed
})
