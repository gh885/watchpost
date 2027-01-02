import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"

import {
  RELEASE_VERSION_INVALID_CHARS,
  RELEASE_VERSION_INVALID_NAMES,
  RELEASE_VERSION_MAX_LENGTH,
  ReleaseVersionSchema,
} from "../src/index.ts"

const decodeVersion = Schema.decodeOption(ReleaseVersionSchema)

const SafeVersionSchema = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9._:@+-]{1,64}$/u),
  Schema.makeFilter((value) => !RELEASE_VERSION_INVALID_NAMES.includes(value.toLowerCase())),
)

describe("ReleaseVersionSchema 校验规则", () => {
  it("普通版本与带空白版本通过", () => {
    assert.isTrue(Option.isSome(decodeVersion("v1.2.3")))
    assert.isTrue(Option.isSome(decodeVersion(" 1.0.0+build.7 ")))
    assert.isTrue(Option.isSome(decodeVersion("release-2024@canary")))
  })

  it("含控制字符或斜杠被拒绝", () => {
    assert.isTrue(Option.isNone(decodeVersion("1.0\n")))
    assert.isTrue(Option.isNone(decodeVersion("\t1.0")))
    assert.isTrue(Option.isNone(decodeVersion("release/v1.0")))
    assert.isTrue(Option.isNone(decodeVersion("release\\v1.0")))
  })

  it("空白版本被拒绝", () => {
    assert.isTrue(Option.isNone(decodeVersion("")))
    assert.isTrue(Option.isNone(decodeVersion("   ")))
  })

  it("保留名忽略大小写与首尾空白", () => {
    assert.isTrue(Option.isNone(decodeVersion("latest")))
    assert.isTrue(Option.isNone(decodeVersion("LATEST")))
    assert.isTrue(Option.isNone(decodeVersion(" Latest ")))
    assert.isTrue(Option.isNone(decodeVersion(".")))
    assert.isTrue(Option.isNone(decodeVersion(" .. ")))
  })
})

const SafeCharSchema = Schema.Literals(["a", "Z", "0", "-", "_", ".", "@", "中"])
const PassLengthSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: RELEASE_VERSION_MAX_LENGTH }),
)
const TooLongLengthSchema = Schema.Int.check(
  Schema.isBetween({
    minimum: RELEASE_VERSION_MAX_LENGTH + 1,
    maximum: RELEASE_VERSION_MAX_LENGTH + 50,
  }),
)
const InvalidCharSchema = Schema.Literals(RELEASE_VERSION_INVALID_CHARS)
const SafeFragmentSchema = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9._-]{0,20}$/u))

describe("ReleaseVersionSchema 版本校验不变量", () => {
  it.prop("合法字符与非保留名通过", { version: SafeVersionSchema }, ({ version }) => {
    assert.isTrue(Option.isSome(decodeVersion(version)), `预期合法版本通过校验：${version}`)
  })

  it.prop(
    "长度 1 到 250 通过",
    { length: PassLengthSchema, char: SafeCharSchema },
    ({ length, char }) => {
      const version = `v${char.repeat(length - 1)}`
      assert.isTrue(Option.isSome(decodeVersion(version)), `预期通过：${version}`)
    },
  )

  it.prop(
    "长度超过 250 被拒绝",
    { length: TooLongLengthSchema, char: SafeCharSchema },
    ({ length, char }) => {
      const version = `v${char.repeat(length - 1)}`
      assert.isTrue(Option.isNone(decodeVersion(version)), `预期拒绝长度 ${length}：${version}`)
    },
  )

  it.prop(
    "含控制字符或斜杠被拒绝",
    { prefix: SafeFragmentSchema, forbidden: InvalidCharSchema, suffix: SafeFragmentSchema },
    ({ prefix, forbidden, suffix }) => {
      assert.isTrue(
        Option.isNone(decodeVersion(`${prefix}${forbidden}${suffix}`)),
        `预期拒绝：${JSON.stringify(`${prefix}${forbidden}${suffix}`)}`,
      )
    },
  )
})
