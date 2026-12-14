import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"

import { readFixtureBytes, readFixtureText } from "../src/fixtures.ts"

describe("fixtures 读取", () => {
  it.effect("按相对路径读取冻结语料目录中的文本与字节", () =>
    Effect.gen(function* () {
      const text = yield* readFixtureText("README.md")
      const bytes = yield* readFixtureBytes("README.md")

      assert.isAbove(text.length, 0)
      assert.strictEqual(new TextDecoder().decode(bytes), text)
    }),
  )
})
