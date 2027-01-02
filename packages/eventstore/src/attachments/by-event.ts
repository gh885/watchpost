import { atDatabase, type Queryable } from "@watchpost/postgres"
import { and, desc, eq, inArray } from "drizzle-orm"
import { Effect } from "effect"

import { events } from "../events/schema.ts"
import { type EventAttachmentSchema } from "./model.ts"
import { attachmentEvent, attachmentProjection, decodeAttachments } from "./projections.ts"
import { eventAttachments } from "./schema.ts"

export const listAttachmentsByEvents = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  eventIds: readonly string[],
) {
  if (eventIds.length === 0)
    return new Map<string, readonly (typeof EventAttachmentSchema.Type)[]>()
  const rows = yield* db
    .select(attachmentProjection)
    .from(eventAttachments)
    .leftJoin(events, attachmentEvent)
    .where(
      and(
        eq(eventAttachments.projectId, projectId),
        inArray(eventAttachments.eventId, [...eventIds]),
      ),
    )
    .orderBy(desc(eventAttachments.receivedAt), desc(eventAttachments.id))
    .pipe(atDatabase)
  const decoded = yield* decodeAttachments(rows)
  const grouped = new Map<string, (typeof EventAttachmentSchema.Type)[]>()
  for (const item of decoded) {
    const list = grouped.get(item.event_id)
    if (list === undefined) grouped.set(item.event_id, [item])
    else list.push(item)
  }
  return grouped
})
