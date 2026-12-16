import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import { Effect, Option, Schema } from "effect"

const FIXTURES_ROOT = resolve(import.meta.dirname, "../../../tests/fixtures")

export const fixturePath = (...segments: readonly string[]): string =>
  join(FIXTURES_ROOT, ...segments)

export const readFixtureBytesSync = (...segments: readonly string[]): Uint8Array =>
  new Uint8Array(readFileSync(fixturePath(...segments)))

export const readFixtureJsonSync = <S extends Schema.Codec<unknown, unknown>>(
  schema: S,
  ...segments: readonly string[]
): S["Type"] =>
  Option.getOrThrow(
    Schema.decodeOption(Schema.fromJsonString(schema))(
      readFileSync(fixturePath(...segments), "utf8"),
    ),
  )

export const readFixtureBytes = Effect.fn("testing.readFixtureBytes")(function* (
  ...segments: readonly string[]
) {
  const buffer = yield* Effect.promise(() => readFile(fixturePath(...segments)))
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
})

export const readFixtureText = Effect.fn("testing.readFixtureText")(function* (
  ...segments: readonly string[]
) {
  return yield* Effect.promise(() => readFile(fixturePath(...segments), "utf8"))
})

export const readFixtureJson = <S extends Schema.Top>(
  schema: S,
  ...segments: readonly string[]
): Effect.Effect<S["Type"], Schema.SchemaError, S["DecodingServices"]> =>
  readFixtureText(...segments).pipe(
    Effect.flatMap((text) => Schema.decodeEffect(Schema.fromJsonString(schema))(text)),
  )
