import { Database } from "@watchpost/postgres"
import { Effect } from "effect"

import { currentAuditContext, recordAudit, type AuditChange } from "./record.ts"

export const auditMutation = Effect.fnUntraced(function* <A, E, R>(
  operation: Effect.Effect<A, E, R>,
  change: (result: A) => Omit<AuditChange, "organizationId" | "actor">,
) {
  const database = yield* Database
  const context = yield* currentAuditContext
  return yield* database.transaction(
    Effect.tap(operation, (result) => recordAudit({ ...context, ...change(result) })),
  )
})
