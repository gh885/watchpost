import { Option, Schema } from "effect"

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const decodeObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
)

export const decodeUtf8 = (bytes: Uint8Array): Option.Option<string> => {
  try {
    return Option.some(decoder.decode(bytes))
  } catch {
    return Option.none()
  }
}

export const parseJsonObject = (line: string): Option.Option<Record<string, unknown>> =>
  decodeObject(line)
