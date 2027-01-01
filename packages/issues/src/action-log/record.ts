import { atDatabase, atDecode, type Queryable } from "@watchpost/postgres"
import { Effect, Option, Schema } from "effect"

import type { RecordActionInput } from "./action-log.ts"
import { IssueActionSchema } from "./model.ts"
import { issueActionLog } from "./schema.ts"

const encodeAction = Schema.encodeEffect(IssueActionSchema)

export const recordAction = Effect.fn("issues.recordAction")(function* (
  db: Queryable,
  input: RecordActionInput,
) {
  const { type, ...data } = yield* encodeAction(input.action).pipe(atDecode)
  yield* db
    .insert(issueActionLog)
    .values({
      projectId: input.projectId,
      issueId: input.action.issueId,
      type,
      source: input.source,
      actorId: Option.getOrNull(input.actorId),
      idempotencyKey: Option.getOrNull(input.idempotencyKey),
      data,
    })
    .onConflictDoNothing()
    .pipe(atDatabase)
})
