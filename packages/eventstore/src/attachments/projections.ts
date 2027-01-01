import { decodeRow, decodeRows, epochOf } from "@watchpost/postgres"

import { EventAttachmentSchema } from "./model.ts"
import { eventAttachments } from "./schema.ts"

export const decodeAttachment = decodeRow(EventAttachmentSchema)
export const decodeAttachments = decodeRows(EventAttachmentSchema)

export const attachmentProjection = {
  id: eventAttachments.id,
  project_id: eventAttachments.projectId,
  event_id: eventAttachments.eventId,
  issue_id: eventAttachments.issueId,
  name: eventAttachments.name,
  type: eventAttachments.type,
  content_type: eventAttachments.contentType,
  size: eventAttachments.size,
  sha1: eventAttachments.sha1,
  received_at: epochOf(eventAttachments.receivedAt),
}
