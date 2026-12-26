import { Effect, Schema, SchemaGetter, Struct, type StandardSchema } from "effect"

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

const discardInvalid = <S extends Schema.Constraint>(
  schema: S,
): Schema.middlewareDecoding<S, S["DecodingServices"]> =>
  Schema.catchDecoding<S>(() => Effect.succeedNone)(schema)

interface DiscardInvalidLambda extends Struct.Lambda {
  <S extends Schema.Constraint>(self: S): S
  readonly "~lambda.out": this["~lambda.in"]
}

const discardInvalidField = Struct.lambda<DiscardInvalidLambda>((schema) => discardInvalid(schema))

export function createSearchParser<
  Fields extends Record<string, Schema.ConstraintDecoder<unknown>>,
>(
  schema: Schema.Struct<Fields>,
  transform?: (value: Schema.Struct.Type<Fields>) => Schema.Struct.Type<Fields>,
) {
  const tolerantFields: Fields = Struct.map(discardInvalidField)(schema.fields)
  const tolerant = Schema.Struct<Fields>(tolerantFields)
  const finalSchema =
    transform === undefined
      ? tolerant
      : tolerant.pipe(
          Schema.decode({
            decode: SchemaGetter.transform(transform),
            encode: SchemaGetter.transform((value) => value),
          }),
        )
  const standard = Schema.toStandardSchemaV1(finalSchema)
  const decode = Schema.decodeUnknownSync(finalSchema)
  const parse = (search: Record<string, unknown>): Schema.Struct.Type<Fields> => decode(search)
  const standardProps: StandardSchema.StandardSchemaV1.Props<
    Schema.Struct.Type<Fields>,
    Schema.Struct.Type<Fields>
  > = {
    version: 1,
    vendor: "effect",
    validate: standard["~standard"].validate,
  }
  return Object.assign(parse, { "~standard": standardProps })
}
