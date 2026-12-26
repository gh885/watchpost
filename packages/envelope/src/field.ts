import { Array, Effect, Option, Schema, SchemaGetter, Struct } from "effect"

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const decodeObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
)

export const decodeUtf8 = Option.liftThrowable((bytes: Uint8Array) => utf8.decode(bytes))

export const parseJsonObject = (line: string): Option.Option<Record<string, unknown>> =>
  decodeObject(line)

export const normalizedCompactTextSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((raw: string) => raw.trim().replaceAll("-", "").toLowerCase()),
    encode: SchemaGetter.transform((value: string) => value),
  }),
)
export const decodeNormalizedCompactText = Schema.decodeUnknownOption(normalizedCompactTextSchema)

const trimmedStringSchema = (maxLength: number) =>
  Schema.String.pipe(
    Schema.decodeTo(Schema.String, {
      decode: SchemaGetter.transform((value: string) => value.trim().slice(0, maxLength)),
      encode: SchemaGetter.transform((value: string) => value),
    }),
    Schema.check(Schema.isMinLength(1)),
  )

export const optionalTrimmed = (value: unknown, maxLength: number): Option.Option<string> =>
  Schema.decodeUnknownOption(trimmedStringSchema(maxLength))(value)

export const discardInvalid = <S extends Schema.Constraint>(schema: S) =>
  Schema.optionalKey(schema).pipe(
    Schema.catchDecoding<Schema.optionalKey<S>>(() => Effect.succeedNone),
  )

export const discardInvalidItems = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
) => {
  const decodeItem = Schema.decodeUnknownResult(schema)
  return Schema.Array(Schema.Unknown).pipe(
    Schema.decodeTo(Schema.Array(Schema.toType(schema)), {
      decode: SchemaGetter.transform((items) => Array.filterMap(items, (item) => decodeItem(item))),
      encode: SchemaGetter.transform((items) => [...items]),
    }),
  )
}

interface Optionalize extends Struct.Lambda {
  <S extends Schema.Constraint>(self: S): Schema.optionalKey<S>
  readonly "~lambda.out": Schema.optionalKey<this["~lambda.in"] & Schema.Constraint>
}

const optionalize = Struct.lambda<Optionalize>((schema) => discardInvalid(schema))

export const discardInvalidFields = <Fields extends Schema.Struct.Fields>(
  fields: Fields,
): { readonly [K in keyof Fields]: Schema.optionalKey<Fields[K]> } =>
  Struct.map(fields, optionalize)
