import { encodeAlertActions, type AlertAction } from "@watchpost/alerts"
import { atDatabase, atDecode, type Queryable } from "@watchpost/postgres"
import { Effect, Schema } from "effect"

import { MonitorNotificationPayloadSchema, type MonitorNotificationPayload } from "./model.ts"
import { monitorNotifications } from "./schema.ts"

const encodePayload = Schema.encodeEffect(MonitorNotificationPayloadSchema)

export const enqueueMonitorNotifications = Effect.fn("monitors.enqueueNotifications")(function* (
  db: Queryable,
  actions: readonly AlertAction[],
  payload: MonitorNotificationPayload,
) {
  if (actions.length === 0) return
  const encodedPayload = yield* encodePayload(payload).pipe(atDecode)
  const encodedTargets = yield* encodeAlertActions(actions).pipe(atDecode)
  yield* db
    .insert(monitorNotifications)
    .values(
      encodedTargets.map((target, actionIndex) => ({
        projectId: payload.project_id,
        monitorKind: payload.kind,
        monitorId: payload.monitor.id,
        incidentId: payload.incident_id,
        event: payload.event,
        actionIndex,
        target,
        payload: encodedPayload,
      })),
    )
    .onConflictDoNothing({
      target: [
        monitorNotifications.incidentId,
        monitorNotifications.event,
        monitorNotifications.actionIndex,
      ],
    })
    .pipe(atDatabase)
})
