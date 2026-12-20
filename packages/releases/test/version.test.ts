import { assert, describe, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"

import {
  RELEASE_VERSION_INVALID_CHARS,
  RELEASE_VERSION_INVALID_NAMES,
  RELEASE_VERSION_MAX_LENGTH,
  ReleaseVersionSchema,
} from "../src/index.ts"

const SafeVersionSchema = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9._:@+-]{1,64}$/u),
  Schema.makeFilter((value) => {
    const lowered = value.toLowerCase()
    return !RELEASE_VERSION_INVALID_NAMES.includes(lowered)
  }),
)

const OverflowVersionSchema = Schema.String.check(Schema.isPattern(/^[a-z0-9]{251,280}$/u))

const InvalidCharSchema = Schema.Literals(RELEASE_VERSION_INVALID_CHARS)

const SafeFragmentSchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._-]{0,20}$/u))

const BoundaryLengthSchema = Schema.Int.check(Schema.isBetween({ minimum: 248, maximum: 253 }))

const SafeCharSchema = Schema.Literals(["a", "Z", "0", "-", "_", ".", "@", "中"])

const isExpectedValidVersion = (value: string): boolean => {
  if (value.length > RELEASE_VERSION_MAX_LENGTH) return false
  if (RELEASE_VERSION_INVALID_CHARS.some((character) => value.includes(character))) return false
  const trimmed = value.trim()
  if (trimmed === "") return false
  return !RELEASE_VERSION_INVALID_NAMES.includes(trimmed.toLowerCase())
}

describe("ReleaseVersionSchema 版本校验不变量", () => {
  it.effect.prop("任意字符串解码结果与版本规格判定严格等价", [Schema.String], ([candidate]) =>
    Effect.sync(() => {
      const decoded = Schema.decodeOption(ReleaseVersionSchema)(candidate)
      assert.strictEqual(
        Option.isSome(decoded),
        isExpectedValidVersion(candidate),
        `版本校验结果与规格不一致：${JSON.stringify(candidate)}`,
      )
    }),
  )

  it.effect.prop("合法字符且非保留名的版本始终通过校验", [SafeVersionSchema], ([version]) =>
    Effect.sync(() => {
      const decoded = Schema.decodeOption(ReleaseVersionSchema)(version)
      assert.isTrue(Option.isSome(decoded), `预期合法版本通过校验：${version}`)
    }),
  )

  it.effect.prop("超过 250 字符的版本始终被拒绝", [OverflowVersionSchema], ([version]) =>
    Effect.sync(() => {
      assert.isAbove(version.length, RELEASE_VERSION_MAX_LENGTH)
      const decoded = Schema.decodeOption(ReleaseVersionSchema)(version)
      assert.isTrue(Option.isNone(decoded))
    }),
  )

  it.effect.prop(
    "250 字符临界长度（含 Unicode 字符）严格按长度上限判定",
    [BoundaryLengthSchema, SafeCharSchema],
    ([length, char]) =>
      Effect.sync(() => {
        const candidate = char.repeat(length)
        const decoded = Schema.decodeOption(ReleaseVersionSchema)(candidate)
        assert.strictEqual(Option.isSome(decoded), length <= RELEASE_VERSION_MAX_LENGTH)
      }),
  )

  it.effect.prop(
    "包含任意控制字符或斜杠的版本始终被拒绝",
    [SafeFragmentSchema, InvalidCharSchema, SafeFragmentSchema],
    ([prefix, forbidden, suffix]) =>
      Effect.sync(() => {
        const candidate = `${prefix}${forbidden}${suffix}`
        const decoded = Schema.decodeOption(ReleaseVersionSchema)(candidate)
        assert.isTrue(Option.isNone(decoded))
      }),
  )

  it.effect("拒绝纯空白与保留名（含大小写与前后空白变体）", () =>
    Effect.sync(() => {
      const rejected = ["", "   ", "\t", ".", "..", "latest", "LATEST", " Latest ", " .. ", " . "]
      for (const candidate of rejected) {
        assert.isTrue(
          Option.isNone(Schema.decodeOption(ReleaseVersionSchema)(candidate)),
          `预期非法版本被拒绝：${candidate}`,
        )
      }
    }),
  )
})
