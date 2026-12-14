import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import { Effect, Schema } from "effect"

const FIXTURES_ROOT = resolve(import.meta.dirname, "../../../tests/fixtures")

export const fixturePath = (...segments: readonly string[]): string =>
  join(FIXTURES_ROOT, ...segments)

export const readFixtureBytes = Effect.fn("testing.readFixtureBytes")(function* (
  ...segments: readonly string[]
) {
  const path = fixturePath(...segments)
  const buffer = yield* Effect.promise(() => readFile(path))
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
})

export const readFixtureText = Effect.fn("testing.readFixtureText")(function* (
  ...segments: readonly string[]
) {
  const path = fixturePath(...segments)
  return yield* Effect.promise(() => readFile(path, "utf8"))
})

export const readFixtureJson = <S extends Schema.Top>(
  schema: S,
  ...segments: readonly string[]
): Effect.Effect<S["Type"], Schema.SchemaError, S["DecodingServices"]> =>
  readFixtureText(...segments).pipe(
    Effect.flatMap((text) => Schema.decodeEffect(Schema.fromJsonString(schema))(text)),
  )
