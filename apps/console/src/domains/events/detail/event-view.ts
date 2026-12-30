import type { StoredEvent } from "@watchpost/contract"
import { Option, Schema, SchemaGetter } from "effect"

import { toDisplayText, type Raw } from "./raw-fields.ts"

export type EntryView = {
  readonly key: string
  readonly value: string
}

export type ContextView = {
  readonly name: string
  readonly entries: readonly EntryView[]
}

export type MessageView = {
  readonly formatted: string | undefined
  readonly params: readonly unknown[] | undefined
}

export type ExtraEntryView = {
  readonly key: string
  readonly value: unknown
}

export type SdkView = {
  readonly name: string | undefined
  readonly version: string | undefined
}

export type DiagnosticView = {
  readonly code: string
  readonly filename: string | undefined
  readonly debugId: string | undefined
}

export type TraceView = {
  readonly traceId: string | undefined
  readonly spanId: string | undefined
}

const passthroughEncode = <T, E>() => SchemaGetter.passthrough<T, E>({ strict: false })

const textSchema = Schema.Unknown.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value: unknown) => toDisplayText(value) ?? ""),
    encode: passthroughEncode(),
  }),
  Schema.check(Schema.isMinLength(1)),
)

const rawRecordSchema = Schema.Record(Schema.String, Schema.Unknown)

const entryViewSchema = Schema.Struct({
  key: Schema.String,
  value: Schema.String,
})

const entryPairSchema = Schema.Array(Schema.Unknown).pipe(
  Schema.decodeTo(entryViewSchema, {
    decode: SchemaGetter.transform((pair) => ({
      key: toDisplayText(pair[0]) ?? "",
      value: toDisplayText(pair[1]) ?? "",
    })),
    encode: passthroughEncode(),
  }),
  Schema.check(Schema.makeFilter((entry) => (entry.key !== "" && entry.value !== "") || "invalid")),
)

const recordEntriesSchema = rawRecordSchema.pipe(
  Schema.decodeTo(Schema.Array(entryViewSchema), {
    decode: SchemaGetter.transform((record) =>
      Object.entries(record).flatMap(([key, value]) => {
        const text = toDisplayText(value)
        return text === undefined ? [] : [{ key, value: text }]
      }),
    ),
    encode: passthroughEncode(),
  }),
)

const decodeEntryPair = Schema.decodeUnknownOption(entryPairSchema)
const decodeRecordEntries = Schema.decodeUnknownOption(recordEntriesSchema)
const decodeRawRecord = Schema.decodeUnknownOption(rawRecordSchema)

const tagsSchema = Schema.Unknown.pipe(
  Schema.decodeTo(Schema.Array(entryViewSchema), {
    decode: SchemaGetter.transform((value: unknown) => {
      if (Array.isArray(value)) {
        return value.flatMap((item) => Option.toArray(decodeEntryPair(item)))
      }
      return Option.getOrElse(decodeRecordEntries(value), () => [])
    }),
    encode: passthroughEncode(),
  }),
)

const contextViewSchema = Schema.Struct({
  name: Schema.String,
  entries: Schema.Array(entryViewSchema),
})

const contextsSchema = rawRecordSchema.pipe(
  Schema.decodeTo(Schema.Array(contextViewSchema), {
    decode: SchemaGetter.transform((contexts) =>
      Object.entries(contexts).flatMap(([name, value]) => {
        const entries = Option.getOrElse(decodeRecordEntries(value), () => [])
        return entries.length === 0 ? [] : [{ name, entries }]
      }),
    ),
    encode: passthroughEncode(),
  }),
)

const extraEntrySchema = Schema.Struct({
  key: Schema.String,
  value: Schema.Unknown,
})

const extraEntriesSchema = rawRecordSchema.pipe(
  Schema.decodeTo(Schema.Array(extraEntrySchema), {
    decode: SchemaGetter.transform((extra) =>
      Object.entries(extra).map(([key, value]) => ({ key, value })),
    ),
    encode: passthroughEncode(),
  }),
)

const sdkSchema = rawRecordSchema.pipe(
  Schema.decodeTo(
    Schema.Struct({
      name: Schema.UndefinedOr(Schema.String),
      version: Schema.UndefinedOr(Schema.String),
    }),
    {
      decode: SchemaGetter.transform((sdk) => ({
        name: toDisplayText(sdk.name),
        version: toDisplayText(sdk.version),
      })),
      encode: passthroughEncode(),
    },
  ),
  Schema.check(
    Schema.makeFilter((sdk) => sdk.name !== undefined || sdk.version !== undefined || "invalid"),
  ),
)

const handledSchema = Schema.Struct({
  exception: Schema.Struct({
    values: Schema.Array(Schema.Unknown),
  }),
}).pipe(
  Schema.decodeTo(Schema.UndefinedOr(Schema.Boolean), {
    decode: SchemaGetter.transform(({ exception }) => {
      const value: Readonly<Record<string, unknown>> = Option.getOrElse(
        Schema.decodeUnknownOption(rawRecordSchema)(exception.values.at(-1)),
        (): Record<string, unknown> => ({}),
      )
      const mechanism: Readonly<Record<string, unknown>> = Option.getOrElse(
        Schema.decodeUnknownOption(rawRecordSchema)(value.mechanism),
        (): Record<string, unknown> => ({}),
      )
      return Option.getOrUndefined(Schema.decodeUnknownOption(Schema.Boolean)(mechanism.handled))
    }),
    encode: passthroughEncode(),
  }),
)

const traceSchema = Schema.Struct({
  contexts: Schema.Struct({
    trace: rawRecordSchema,
  }),
}).pipe(
  Schema.decodeTo(
    Schema.Struct({
      traceId: Schema.UndefinedOr(Schema.String),
      spanId: Schema.UndefinedOr(Schema.String),
    }),
    {
      decode: SchemaGetter.transform(({ contexts }) => ({
        traceId: toDisplayText(contexts.trace.trace_id),
        spanId: toDisplayText(contexts.trace.span_id),
      })),
      encode: passthroughEncode(),
    },
  ),
)

const diagnosticSchema = Schema.Struct({
  type: textSchema,
  data: Schema.optionalKey(Schema.Unknown),
}).pipe(
  Schema.decodeTo(
    Schema.Struct({
      code: Schema.String,
      filename: Schema.UndefinedOr(Schema.String),
      debugId: Schema.UndefinedOr(Schema.String),
    }),
    {
      decode: SchemaGetter.transform(({ type, data }) => {
        const fields: Readonly<Record<string, unknown>> = Option.getOrElse(
          decodeRawRecord(data),
          (): Record<string, unknown> => ({}),
        )
        return {
          code: type,
          filename: toDisplayText(fields.filename),
          debugId: toDisplayText(fields.debug_id),
        }
      }),
      encode: passthroughEncode(),
    },
  ),
)

const decodeTags = Schema.decodeUnknownOption(tagsSchema)
const decodeContexts = Schema.decodeUnknownOption(contextsSchema)
const decodeExtraEntries = Schema.decodeUnknownOption(extraEntriesSchema)
const decodeSdk = Schema.decodeUnknownOption(sdkSchema)
const decodeHandled = Schema.decodeUnknownOption(handledSchema)
const decodeTrace = Schema.decodeUnknownOption(traceSchema)
const decodeDiagnostic = Schema.decodeUnknownOption(diagnosticSchema)

export function tagsFrom(raw: Raw): readonly EntryView[] {
  return Option.getOrElse(decodeTags(raw.tags), () => []).toSorted((left, right) =>
    left.key.localeCompare(right.key),
  )
}

export function contextsFrom(raw: Raw): readonly ContextView[] {
  return Option.getOrElse(decodeContexts(raw.contexts), () => [])
}

export function extraEntriesFrom(raw: Raw): readonly ExtraEntryView[] {
  return Option.getOrElse(decodeExtraEntries(raw.extra), () => [])
}

export function messageFrom(event: StoredEvent): MessageView | undefined {
  const message = event.event.message
  if (message === undefined) return undefined
  const formatted = message.formatted ?? message.template
  const params =
    message.params !== undefined && message.params.length > 0 ? message.params : undefined
  if (formatted === undefined && params === undefined) return undefined
  return { formatted, params }
}

export function sdkFrom(raw: Raw): SdkView | undefined {
  return Option.getOrUndefined(decodeSdk(raw.sdk))
}

export function handledFrom(raw: Raw): boolean | undefined {
  return Option.getOrUndefined(decodeHandled(raw))
}

export function traceFrom(raw: Raw): TraceView {
  return Option.getOrElse(decodeTrace(raw), () => ({ traceId: undefined, spanId: undefined }))
}

export function diagnosticsFrom(raw: Raw): readonly DiagnosticView[] {
  const errors = Option.getOrElse(
    Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(raw.errors),
    () => [],
  )
  return errors.flatMap((item) => Option.toArray(decodeDiagnostic(item)))
}
