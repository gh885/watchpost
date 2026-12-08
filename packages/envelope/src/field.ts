import { Effect, Schema, Struct } from "effect"

export const discardInvalid = <S extends Schema.Constraint>(schema: S) =>
  Schema.optionalKey(schema).pipe(
    Schema.catchDecoding<Schema.optionalKey<S>>(() => Effect.succeedNone),
  )

interface Optionalize extends Struct.Lambda {
  <S extends Schema.Constraint>(self: S): Schema.optionalKey<S>
  readonly "~lambda.out": Schema.optionalKey<this["~lambda.in"] & Schema.Constraint>
}

const optionalize = Struct.lambda<Optionalize>((schema) => discardInvalid(schema))

export const discardInvalidFields = <Fields extends Schema.Struct.Fields>(
  fields: Fields,
): { readonly [K in keyof Fields]: Schema.optionalKey<Fields[K]> } =>
  Struct.map(fields, optionalize)
