import type {
  OutboxConsumerService,
  OutboxDelivery,
  OutboxFailOptions,
} from "@watchpost/alerts/service"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect } from "effect"

import type { CronMonitorId } from "../crons/model.ts"
import type { MonitorStoreError } from "../shared.ts"
import type { UptimeMonitorId } from "../uptime/model.ts"
import type { MonitorDeliveryRecord, MonitorNotificationPayload } from "./model.ts"

export type MonitorOutboxError = MonitorStoreError
export type MonitorDelivery = OutboxDelivery<MonitorNotificationPayload>
export type MonitorFailOptions = OutboxFailOptions

/** @effect-expect-leaking Db */
export class MonitorNotificationOutbox extends Context.Service<
  MonitorNotificationOutbox,
  OutboxConsumerService<MonitorNotificationPayload, MonitorOutboxError> & {
    readonly listByMonitor: (
      projectId: ProjectId,
      monitorId: CronMonitorId | UptimeMonitorId,
      limit: number,
    ) => Effect.Effect<readonly MonitorDeliveryRecord[], MonitorOutboxError, Db>
  }
>()("watchpost/monitors/MonitorNotificationOutbox") {}
