import { Option, Schema, SchemaGetter } from "effect"

export type SearchPatch<T> = { readonly [K in keyof T]?: T[K] | undefined }

export const NonEmptyStringSchema = Schema.String.check(Schema.isMinLength(1))

const NumericProjectIdSchema = Schema.Number.check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform(String),
    encode: SchemaGetter.transform(Number),
  }),
)

export const ProjectIdParamSchema = Schema.Union([
  NonEmptyStringSchema,
  NumericProjectIdSchema,
]).pipe(Schema.brand("ProjectId"))

export const TimestampParamSchema = Schema.Union([Schema.Finite, Schema.FiniteFromString])
  .check(Schema.isGreaterThan(0))
  .pipe(
    Schema.decode({
      decode: SchemaGetter.transform(Math.floor),
      encode: SchemaGetter.transform((value: number) => value),
    }),
  )

export const BooleanParamSchema = Schema.Union([Schema.Literal(true), Schema.Literal("true")]).pipe(
  Schema.decodeTo(Schema.Boolean, {
    decode: SchemaGetter.transform(() => true),
    encode: SchemaGetter.transform(() => true),
  }),
)

export function createSearchParser<
  Fields extends Record<string, Schema.ConstraintDecoder<unknown>>,
>(schema: Schema.Struct<Fields>) {
  const fields = Object.entries(schema.fields).map(
    ([key, field]) => [key, Schema.decodeUnknownOption(field)] as const,
  )
  const decode = Schema.decodeUnknownSync(schema)
  return (search: Record<string, unknown>): Schema.Struct.Type<Fields> => {
    const filtered: Record<string, unknown> = {}
    for (const [key, isValid] of fields) {
      if (Option.isSome(isValid(search[key]))) filtered[key] = search[key]
    }
    return decode(filtered)
  }
}
