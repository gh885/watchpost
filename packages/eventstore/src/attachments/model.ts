import {
  DEFAULT_ATTACHMENT_NAME,
  DEFAULT_ATTACHMENT_TYPE,
  EventIdSchema,
  MAX_ATTACHMENT_BYTES,
  TimestampSchema,
} from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Option, Schema } from "effect"

export { DEFAULT_ATTACHMENT_TYPE, MAX_ATTACHMENT_BYTES }
const DEFAULT_CONTENT_TYPE = "application/octet-stream"
const MAX_FILENAME_LENGTH = 255

const EXTENSION_CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".log": "text/plain",
  ".md": "text/markdown",
  ".json": "application/json",
  ".xml": "application/xml",
  ".html": "text/html",
  ".htm": "text/html",
  ".csv": "text/csv",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".gz": "application/gzip",
}

export const AttachmentIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("AttachmentId"),
)
export type AttachmentId = typeof AttachmentIdSchema.Type

export const EventAttachmentSchema = Schema.Struct({
  id: AttachmentIdSchema,
  project_id: ProjectIdSchema,
  event_id: EventIdSchema,
  issue_id: Schema.OptionFromNullOr(IssueIdSchema),
  name: Schema.String,
  type: Schema.String,
  content_type: Schema.String,
  size: Schema.Int,
  sha1: Schema.String,
  received_at: TimestampSchema,
}).annotate({
  identifier: "EventAttachment",
  title: "事件附件",
  description: "事件或反馈关联的附件元数据",
})
export type EventAttachment = typeof EventAttachmentSchema.Type

const stripControlChars = (input: string): string => {
  let out = ""
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) out += input[i]
  }
  return out
}

export const sanitizeAttachmentName = (raw: string): string => {
  const normalized = raw.replaceAll("\\", "/")
  const base = normalized.slice(normalized.lastIndexOf("/") + 1)
  const cleaned = stripControlChars(base)
    .replaceAll('"', "")
    .replaceAll(";", "_")
    .trim()
    .slice(0, MAX_FILENAME_LENGTH)
  return cleaned.length === 0 || cleaned === "." || cleaned === ".."
    ? DEFAULT_ATTACHMENT_NAME
    : cleaned
}

export const normalizeAttachmentContentType = (
  contentType: Option.Option<string>,
  filename: string,
): string => {
  if (Option.isSome(contentType)) {
    const primary = contentType.value.split(";")[0]?.trim().toLowerCase() ?? ""
    if (primary.length > 0 && primary !== DEFAULT_CONTENT_TYPE) {
      return primary
    }
  }
  const dot = filename.lastIndexOf(".")
  if (dot >= 0) {
    const ext = filename.slice(dot).toLowerCase()
    const guessed = EXTENSION_CONTENT_TYPES[ext]
    if (guessed !== undefined) return guessed
  }
  return DEFAULT_CONTENT_TYPE
}

export const isPreviewableImageContentType = (contentType: string): boolean => {
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? ""
  return (
    normalized === "image/png" ||
    normalized === "image/jpeg" ||
    normalized === "image/gif" ||
    normalized === "image/webp"
  )
}
