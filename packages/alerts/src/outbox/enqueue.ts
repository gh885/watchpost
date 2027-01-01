import { atDatabase, atDecode, type Queryable } from "@watchpost/postgres"
import { Effect, Option, Schema } from "effect"

import { encodeAlertActions } from "../channel/model.ts"
import { NOTIFICATION_PAYLOAD_VERSION, NotificationPayloadSchema } from "./model.ts"
import type { EnqueueInput } from "./notification-outbox.ts"
import { notificationOutbox } from "./schema.ts"

const encodePayload = Schema.encodeEffect(NotificationPayloadSchema)

export const enqueue = Effect.fn("alerts.enqueue")(function* (
  db: Queryable,
  hitId: string,
  input: EnqueueInput,
) {
  if (input.actions.length === 0) return
  const payload = yield* encodePayload({
    version: NOTIFICATION_PAYLOAD_VERSION,
    rule: { id: input.ruleId, name: input.ruleName },
    project_id: input.projectId,
    issue_id: input.issueId,
    event_id: input.eventId,
    ...(Option.isSome(input.environment) ? { environment: input.environment.value } : {}),
    condition: input.condition,
    observed: input.observed,
    fired_at: input.firedAt,
  }).pipe(atDecode)
  const targets = yield* encodeAlertActions(input.actions).pipe(atDecode)
  yield* db
    .insert(notificationOutbox)
    .values(
      targets.map((target, actionIndex) => ({
        ruleId: input.ruleId,
        hitId,
        actionIndex,
        target,
        payload,
      })),
    )
    .onConflictDoNothing({ target: [notificationOutbox.hitId, notificationOutbox.actionIndex] })
    .pipe(atDatabase)
})
