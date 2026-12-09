import { Schema } from "effect"

export const RawEventSchema = Schema.Record(Schema.String, Schema.Unknown)

export type RawEvent = typeof RawEventSchema.Type
