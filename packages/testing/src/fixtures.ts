import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"

import { Effect } from "effect"

const FIXTURES_ROOT = resolve(import.meta.dirname, "../../../tests/fixtures")

const fixturePath = (...segments: readonly string[]): string => join(FIXTURES_ROOT, ...segments)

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
