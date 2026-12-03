import { Effect, Schema } from "effect"

export const discardInvalid = <S extends Schema.Constraint>(schema: S) =>
  Schema.optional(schema).pipe(Schema.catchDecoding<Schema.optional<S>>(() => Effect.succeedNone))

export const discardInvalidFields = <Fields extends Schema.Struct.Fields>(
  fields: Fields,
): { readonly [K in keyof Fields]: Schema.optional<Fields[K]> } =>
  Object.fromEntries(
    Object.entries(fields).map(([key, schema]) => [key, discardInvalid(schema)]),
  ) as unknown as { readonly [K in keyof Fields]: Schema.optional<Fields[K]> }
