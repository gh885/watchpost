import { Effect, Option, Record, Schema } from "effect"

export type SyncSchema = Schema.Top & { readonly DecodingServices: never }

export const makeDecoder =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (input: I): A =>
    Option.getOrThrow(Schema.decodeOption(schema)(input))

export const listSchema = <const K extends string, S extends SyncSchema>(key: K, item: S) =>
  Schema.Struct(Record.singleton(key, Schema.Array(item)))

export const decodeJson = <S extends SyncSchema>(
  schema: S,
  text: string,
): Effect.Effect<S["Type"]> =>
  Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(Effect.orDie)
