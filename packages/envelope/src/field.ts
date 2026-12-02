import { Effect, Schema } from "effect";

export const discardInvalid = <S extends Schema.Constraint>(schema: S) =>
  Schema.optional(schema).pipe(Schema.catchDecoding<Schema.optional<S>>(() => Effect.succeedNone));
