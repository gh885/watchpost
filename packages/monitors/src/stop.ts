import { TxDb, atDatabase } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, eq, ne, sql } from "drizzle-orm"
import { Effect } from "effect"

import type { CronMonitorId } from "./crons/model.ts"
import { cronMonitorEnvironments, cronMonitors } from "./crons/schema.ts"
import { monitorNotifications } from "./notifications/schema.ts"
import type { UptimeMonitorId } from "./uptime/model.ts"
import { uptimeMonitors } from "./uptime/schema.ts"

export type StopTarget =
  | { readonly kind: "project" }
  | { readonly kind: "cron"; readonly id: CronMonitorId }
  | { readonly kind: "uptime"; readonly id: UptimeMonitorId }

export const cancelMonitorNotifications = Effect.fnUntraced(function* (
  projectId: ProjectId,
  target: StopTarget,
) {
  const db = yield* TxDb
  yield* db
    .delete(monitorNotifications)
    .where(
      and(
        eq(monitorNotifications.projectId, projectId),
        ne(monitorNotifications.state, "delivered"),
        target.kind === "project"
          ? undefined
          : and(
              eq(monitorNotifications.monitorKind, target.kind),
              eq(monitorNotifications.monitorId, target.id),
            ),
      ),
    )
    .pipe(atDatabase)
})

export const stopProjectMonitors = Effect.fn("monitors.stopProject")(function* (
  projectId: ProjectId,
) {
  const db = yield* TxDb
  yield* db
    .update(cronMonitors)
    .set({ status: "disabled", updatedAt: sql`now()` })
    .where(and(eq(cronMonitors.projectId, projectId), eq(cronMonitors.status, "active")))
    .pipe(atDatabase)
  yield* db
    .update(cronMonitorEnvironments)
    .set({ nextCheckin: null, nextCheckinLatest: null })
    .where(eq(cronMonitorEnvironments.projectId, projectId))
    .pipe(atDatabase)
  yield* db
    .update(uptimeMonitors)
    .set({
      status: "disabled",
      nextCheckAt: null,
      leaseUntil: null,
      leaseToken: null,
      updatedAt: sql`now()`,
    })
    .where(and(eq(uptimeMonitors.projectId, projectId), eq(uptimeMonitors.status, "active")))
    .pipe(atDatabase)
  yield* cancelMonitorNotifications(projectId, { kind: "project" })
})
