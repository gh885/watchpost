import { Option, Schema } from "effect"

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const decodeObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
)

export const decodeUtf8 = Option.liftThrowable((bytes: Uint8Array) => decoder.decode(bytes))

export const parseJsonObject = (line: string): Option.Option<Record<string, unknown>> =>
  decodeObject(line)
