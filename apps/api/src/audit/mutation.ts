import { NotFoundError } from "@watchpost/failure"
import { Database } from "@watchpost/postgres"
import { lockEnabledProject } from "@watchpost/projects/db"
import type { ProjectId } from "@watchpost/wire"
import { Effect } from "effect"

import { currentAuditContext, recordAudit, type AuditChange } from "./record.ts"

export type ChangeOf<A> = (result: A) => Omit<AuditChange, "organizationId" | "actor">

export const auditProjectChildMutation = <A, E, R>(
  projectId: ProjectId,
  operation: Effect.Effect<A, E, R>,
  change: ChangeOf<A>,
) =>
  auditMutation(
    Effect.gen(function* () {
      const enabled = yield* lockEnabledProject(projectId)
      if (!enabled) return yield* new NotFoundError()
      return yield* operation
    }),
    change,
  )

export const auditMutation = Effect.fnUntraced(function* <A, E, R>(
  operation: Effect.Effect<A, E, R>,
  change: ChangeOf<A>,
) {
  const database = yield* Database
  const context = yield* currentAuditContext
  return yield* database.transaction(
    Effect.tap(operation, (result) => recordAudit({ ...context, ...change(result) })),
  )
})
