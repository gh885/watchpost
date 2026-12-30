import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import { Effect, Option, Schema } from "effect"

const FIXTURES_ROOT = resolve(import.meta.dirname, "../../../tests/fixtures")

const fixturePath = (...segments: readonly string[]): string => join(FIXTURES_ROOT, ...segments)

export const readFixtureBytesSync = (...segments: readonly string[]): Uint8Array =>
  new Uint8Array(readFileSync(fixturePath(...segments)))

export const readFixtureBytes = Effect.fn("testing.readFixtureBytes")(function* (
  ...segments: readonly string[]
) {
  const buffer = yield* Effect.promise(() => readFile(fixturePath(...segments)))
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
})

export const readFixtureJson = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  ...segments: readonly string[]
): S["Type"] =>
  Option.getOrThrow(
    Schema.decodeUnknownOption(schema)(JSON.parse(readFileSync(fixturePath(...segments), "utf8"))),
  )
