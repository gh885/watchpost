import type { AlertAction } from "@watchpost/alerts"
import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { CronMonitorId } from "../crons/model.ts"
import type { UptimeMonitorId } from "../uptime/model.ts"
import type { MonitorDeliveryRecord, MonitorNotificationPayload } from "./model.ts"

export type MonitorOutboxError = UnavailableError | CorruptError

export type MonitorDelivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly target: AlertAction
  readonly payload: MonitorNotificationPayload
}

export type MonitorFailOptions = {
  readonly reason: string
  readonly retryAfter: Option.Option<number>
}

/** @effect-expect-leaking Db */
export class MonitorNotificationOutbox extends Context.Service<
  MonitorNotificationOutbox,
  {
    readonly claim: (
      leaseSeconds: number,
    ) => Effect.Effect<Option.Option<MonitorDelivery>, MonitorOutboxError>
    readonly listByMonitor: (
      projectId: ProjectId,
      monitorId: CronMonitorId | UptimeMonitorId,
      limit: number,
    ) => Effect.Effect<readonly MonitorDeliveryRecord[], MonitorOutboxError, Db>
    readonly complete: (delivery: MonitorDelivery) => Effect.Effect<boolean, MonitorOutboxError, Db>
    readonly fail: (
      delivery: MonitorDelivery,
      options: MonitorFailOptions,
    ) => Effect.Effect<boolean, MonitorOutboxError, Db>
    readonly exhaust: (delivery: MonitorDelivery) => Effect.Effect<boolean, MonitorOutboxError, Db>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<number, MonitorOutboxError, Db>
  }
>()("watchpost/monitors/MonitorNotificationOutbox") {}
