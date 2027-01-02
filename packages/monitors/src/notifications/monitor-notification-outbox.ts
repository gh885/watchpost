import { AlertActionSchema } from "@watchpost/alerts"
import type { OutboxConsumerService, OutboxDelivery, OutboxFailOptions } from "@watchpost/alerts/db"
import {
  Db,
  atDatabase,
  decodeRows,
  deliveryLeaseOps,
  epochOf,
  epochOfNullable,
  leaseQueueStateCounts,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Context, Effect, Layer, Schema, Struct } from "effect"

import type { CronMonitorId } from "../crons/model.ts"
import type { MonitorStoreError } from "../model.ts"
import type { UptimeMonitorId } from "../uptime/model.ts"
import {
  MonitorDeliveryRecordSchema,
  MonitorNotificationPayloadSchema,
  type MonitorDeliveryRecord,
  type MonitorNotificationPayload,
} from "./model.ts"
import { monitorNotifications } from "./schema.ts"

export type MonitorOutboxError = MonitorStoreError
export type MonitorDelivery = OutboxDelivery<MonitorNotificationPayload>
export type MonitorFailOptions = OutboxFailOptions

const decodeDeliveries = decodeRows(MonitorDeliveryRecordSchema)
const decodeClaimed = Schema.decodeUnknownOption(
  createSelectSchema(monitorNotifications, {
    target: AlertActionSchema,
    payload: MonitorNotificationPayloadSchema,
  })
    .mapFields(
      Struct.pick([
        "id",
        "attempts",
        "target",
        "payload",
        "projectId",
        "monitorKind",
        "monitorId",
        "incidentId",
        "event",
      ]),
    )
    .check(
      Schema.makeFilter(
        ({ projectId, monitorKind, monitorId, incidentId, event, payload }) =>
          projectId === payload.project_id &&
          monitorKind === payload.kind &&
          monitorId === payload.monitor.id &&
          incidentId === payload.incident_id &&
          event === payload.event,
      ),
    ),
)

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
>()("watchpost/monitors/MonitorNotificationOutbox") {
  static readonly layer = Layer.succeed(
    MonitorNotificationOutbox,
    MonitorNotificationOutbox.of({
      ...deliveryLeaseOps(monitorNotifications, {
        spanPrefix: "MonitorNotificationOutbox",
        decode: decodeClaimed,
      }),
      listByMonitor: Effect.fn("MonitorNotificationOutbox.listByMonitor")(
        function* (projectId, monitorId, limit) {
          const db = yield* Db
          const rows = yield* db
            .select({
              id: monitorNotifications.id,
              projectId: monitorNotifications.projectId,
              monitorKind: monitorNotifications.monitorKind,
              monitorId: monitorNotifications.monitorId,
              incidentId: monitorNotifications.incidentId,
              event: monitorNotifications.event,
              target: monitorNotifications.target,
              state: monitorNotifications.state,
              attempts: monitorNotifications.attempts,
              lastError: monitorNotifications.lastError,
              availableAt: epochOf(monitorNotifications.availableAt),
              createdAt: epochOf(monitorNotifications.createdAt),
              deliveredAt: epochOfNullable(monitorNotifications.deliveredAt),
            })
            .from(monitorNotifications)
            .where(
              and(
                eq(monitorNotifications.projectId, projectId),
                eq(monitorNotifications.monitorId, monitorId),
              ),
            )
            .orderBy(desc(monitorNotifications.createdAt), desc(monitorNotifications.id))
            .limit(limit)
            .pipe(atDatabase)
          return yield* decodeDeliveries(rows)
        },
      ),
    }),
  )
}

export const monitorNotificationQueueStats = Effect.fn("MonitorNotificationOutbox.stats")(
  function* () {
    const db = yield* Db
    return yield* leaseQueueStateCounts(db, monitorNotifications)
  },
)
