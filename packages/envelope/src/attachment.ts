import { Option } from "effect"

import type { Envelope } from "./parse.ts"

const DEFAULT_ATTACHMENT_TYPE = "event.attachment"
const DEFAULT_ATTACHMENT_NAME = "attachment"

export type DecodedAttachment = {
  readonly filename: string
  readonly contentType: Option.Option<string>
  readonly attachmentType: string
  readonly data: Uint8Array
}

const nonEmptyTrimmed = (value: string | undefined): Option.Option<string> => {
  if (value === undefined) return Option.none()
  const trimmed = value.trim()
  return trimmed.length === 0 ? Option.none() : Option.some(trimmed)
}

export const decodeAttachments = (envelope: Envelope): readonly DecodedAttachment[] =>
  envelope.items
    .filter((item) => item.header.type === "attachment")
    .map((item) => ({
      filename: Option.getOrElse(
        nonEmptyTrimmed(item.header.filename),
        () => DEFAULT_ATTACHMENT_NAME,
      ),
      contentType: nonEmptyTrimmed(item.header.content_type),
      attachmentType: Option.getOrElse(
        nonEmptyTrimmed(item.header.attachment_type),
        () => DEFAULT_ATTACHMENT_TYPE,
      ),
      data: item.payload,
    }))
