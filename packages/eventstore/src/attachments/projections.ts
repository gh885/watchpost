import { decodeRow, decodeRows, epochOf } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"

import { events } from "../events/schema.ts"
import { EventAttachmentSchema } from "./model.ts"
import { eventAttachments } from "./schema.ts"

export const decodeAttachment = decodeRow(EventAttachmentSchema)
export const decodeAttachments = decodeRows(EventAttachmentSchema)

export const attachmentEvent = and(
  eq(events.projectId, eventAttachments.projectId),
  eq(events.eventId, eventAttachments.eventId),
)

export const attachmentProjection = {
  id: eventAttachments.id,
  project_id: eventAttachments.projectId,
  event_id: eventAttachments.eventId,
  issue_id: events.issueId,
  name: eventAttachments.name,
  type: eventAttachments.type,
  content_type: eventAttachments.contentType,
  size: eventAttachments.size,
  sha1: eventAttachments.sha1,
  received_at: epochOf(eventAttachments.receivedAt),
}
