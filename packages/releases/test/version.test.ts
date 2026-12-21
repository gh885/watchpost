import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"

import {
  RELEASE_VERSION_INVALID_CHARS,
  RELEASE_VERSION_INVALID_NAMES,
  ReleaseVersionSchema,
} from "../src/index.ts"

const decodeVersion = Schema.decodeOption(ReleaseVersionSchema)

const SafeVersionSchema = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9._:@+-]{1,64}$/u),
  Schema.makeFilter((value) => !RELEASE_VERSION_INVALID_NAMES.includes(value.toLowerCase())),
)

const InvalidCharSchema = Schema.Literals(RELEASE_VERSION_INVALID_CHARS)
const SafeFragmentSchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._-]{0,20}$/u))
const BoundaryLengthSchema = Schema.Int.check(Schema.isBetween({ minimum: 248, maximum: 253 }))
const SafeCharSchema = Schema.Literals(["a", "Z", "0", "-", "_", ".", "@", "中"])

describe("ReleaseVersionSchema 版本校验不变量", () => {
  it.prop("合法字符且非保留名的版本始终通过校验", { version: SafeVersionSchema }, ({ version }) => {
    assert.isTrue(Option.isSome(decodeVersion(version)), `预期合法版本通过校验：${version}`)
  })

  it.prop(
    "250 字符临界长度（含 Unicode 字符）严格按长度上限判定",
    { length: BoundaryLengthSchema, char: SafeCharSchema },
    ({ length, char }) => {
      assert.strictEqual(Option.isSome(decodeVersion(char.repeat(length))), length <= 250)
    },
  )

  it.prop(
    "包含任意控制字符或斜杠的版本始终被拒绝",
    { prefix: SafeFragmentSchema, forbidden: InvalidCharSchema, suffix: SafeFragmentSchema },
    ({ prefix, forbidden, suffix }) => {
      assert.isTrue(Option.isNone(decodeVersion(`${prefix}${forbidden}${suffix}`)))
    },
  )

  it.each(["", "   ", "\t", ".", "..", "latest", "LATEST", " Latest ", " .. ", " . "])(
    "拒绝纯空白与保留名：%j",
    (candidate) => {
      assert.isTrue(Option.isNone(decodeVersion(candidate)))
    },
  )
})
