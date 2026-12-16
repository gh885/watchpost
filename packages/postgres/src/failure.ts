import { CorruptError, UnavailableError } from "@watchpost/failure"
import { EffectDrizzleError, EffectDrizzleQueryError } from "drizzle-orm/effect-core"
import { Effect, type Option, Schema } from "effect"
import { SqlError } from "effect/sql/SqlError"

class DecodeFault extends Schema.TaggedError<DecodeFault, { readonly brand: unique symbol }>()(
  "DecodeFault",
  {
    cause: Schema.Defect(),
  },
) {}

export type DatabaseFault = SqlError | EffectDrizzleError | EffectDrizzleQueryError

export const isDatabaseFault = (cause: unknown): cause is DatabaseFault =>
  cause instanceof SqlError ||
  cause instanceof EffectDrizzleError ||
  cause instanceof EffectDrizzleQueryError

export const atDatabase = <A, E, R>(
  self: Effect.Effect<A, E, R>,
): Effect.Effect<A, UnavailableError, R> =>
  self.pipe(
    Effect.tapCause((cause) => Effect.logError("数据库操作失败", cause)),
    Effect.mapError(() => new UnavailableError({ reason: "SqlError" })),
  )

export const atDecode = <A, E, R>(
  self: Effect.Effect<A, E, R>,
): Effect.Effect<A, CorruptError, R> =>
  self.pipe(
    Effect.tapCause((cause) => Effect.logError("数据无法解码", cause)),
    Effect.mapError(() => new CorruptError()),
  )

export const attemptDecode = <A>(run: () => A) =>
  Effect.try({ try: run, catch: (cause) => new DecodeFault({ cause }) }).pipe(atDecode)

export const decodeRow = <S extends Schema.Top>(schema: S) => {
  const decode = Schema.decodeUnknownEffect(schema)
  return (row: unknown): Effect.Effect<S["Type"], CorruptError, S["DecodingServices"]> =>
    decode(row).pipe(atDecode)
}

export const decodeRows = <S extends Schema.Top>(schema: S) => {
  const decode = Schema.decodeUnknownEffect(Schema.Array(schema))
  return (
    rows: readonly unknown[],
  ): Effect.Effect<readonly S["Type"][], CorruptError, S["DecodingServices"]> =>
    decode(rows).pipe(atDecode)
}

export const decodeFirst = <S extends Schema.Top>(schema: S) => {
  const decode = decodeRow(schema)
  return (
    rows: readonly unknown[],
  ): Effect.Effect<Option.Option<S["Type"]>, CorruptError, S["DecodingServices"]> =>
    rows[0] === undefined ? Effect.succeedNone : Effect.asSome(decode(rows[0]))
}
