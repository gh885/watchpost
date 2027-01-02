import { TimestampSchema } from "@watchpost/contract"
import { Effect, Schema, SchemaGetter, Struct } from "effect"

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

export const TimestampParamSchema = Schema.Union([Schema.Finite, Schema.FiniteFromString]).pipe(
  Schema.decodeTo(TimestampSchema),
)

export const BooleanParamSchema = Schema.Union([
  Schema.Boolean,
  Schema.Literals(["true", "false"]),
]).pipe(
  Schema.decodeTo(Schema.Boolean, {
    decode: SchemaGetter.transform((value) => value === true || value === "true"),
    encode: SchemaGetter.transform((value) => value),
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

export const searchParamWithDefault = <S extends Schema.Constraint>(schema: S, value: S["Type"]) =>
  Schema.withDecodingDefaultTypeKey(Effect.succeed(value))(discardInvalidField(schema))

export function createSearchParser<
  Fields extends Record<string, Schema.ConstraintDecoder<unknown>>,
>(
  schema: Schema.Struct<Fields>,
  options?: {
    readonly transform?: (value: Schema.Struct.Type<Fields>) => Schema.Struct.Type<Fields>
  },
) {
  const tolerantFields: Fields = Struct.map(discardInvalidField)(schema.fields)
  const tolerant = Schema.Struct<Fields>(tolerantFields)
  const finalSchema =
    options?.transform === undefined
      ? tolerant
      : tolerant.pipe(
          Schema.decode({
            decode: SchemaGetter.transform(options.transform),
            encode: SchemaGetter.transform((value) => value),
          }),
        )
  const decodeBase = Schema.decodeUnknownSync(finalSchema)
  const parse = (search: Record<string, unknown>): Schema.Struct.Type<Fields> =>
    decodeBase(
      Object.fromEntries(Object.entries(search).filter(([, value]) => value !== undefined)),
    )
  const standard = Schema.toStandardSchemaV1(finalSchema)
  return Object.assign(parse, { "~standard": standard["~standard"] })
}
