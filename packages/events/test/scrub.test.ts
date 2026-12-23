import { assert, describe, it } from "@effect/vitest"
import type { RawEvent } from "@watchpost/events/interfaces"
import { Option, Schema } from "effect"

import {
  REDACTED_TEXT,
  SENSITIVE_COOKIE_KEY_PATTERN,
  SENSITIVE_KEY_PATTERN,
} from "../src/normalize/scrub/regexes.ts"
import { scrubEvent } from "../src/normalize/scrub/scrub.ts"

const SecretTokenSchema = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{12,24}$/u))

const SafeWordSchema = Schema.String.check(
  Schema.isPattern(/^[a-z]{3,10}$/u),
  Schema.makeFilter(
    (word) => !SENSITIVE_KEY_PATTERN.test(word) && !SENSITIVE_COOKIE_KEY_PATTERN.test(word),
  ),
)

const SensitiveKeySchema = Schema.Literals([
  "password",
  "db_secret",
  "passwd",
  "api_key",
  "api-key",
  "apikey",
  "Authorization",
  "credentials",
  "mysql_pwd",
  "private_key",
  "x-access-token",
  "otp",
  "two-factor",
  "sessionid",
  "csrf_token",
])

const CardDigits14Schema = Schema.String.check(Schema.isPattern(/^[0-9]{14}$/u))

const CardSeparatorSchema = Schema.Literals(["", "-", " "])

const NonZeroDigitOffsetSchema = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 9 }))

const PathSegmentsSchema = Schema.Array(SafeWordSchema).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(6),
)

const NestedKeySchema = Schema.Union([
  SafeWordSchema,
  SensitiveKeySchema,
  Schema.Literals(["Cookie", "set-cookie", "User-Agent", "headers", "tags"]),
])

const NestedLeafSchema = Schema.Union([
  SafeWordSchema,
  Schema.Int.check(Schema.isBetween({ minimum: -100, maximum: 100 })),
  Schema.Boolean,
  Schema.Null,
])

const luhnCheckDigit = (digitsWithoutCheck: string): number => {
  let sum = 0
  let doubleNext = true
  for (let index = digitsWithoutCheck.length - 1; index >= 0; index -= 1) {
    let digit = Number(digitsWithoutCheck[index])
    if (doubleNext) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    doubleNext = !doubleNext
  }
  return (10 - (sum % 10)) % 10
}

const formatVisa16 = (body14: string, checkDigit: number, separator: string): string => {
  const digits = `4${body14}${checkDigit}`
  if (separator === "") return digits
  return `${digits.slice(0, 4)}${separator}${digits.slice(4, 8)}${separator}${digits.slice(8, 12)}${separator}${digits.slice(12, 16)}`
}

const buildNestedAtPath = (
  segments: readonly string[],
  leaf: Record<string, unknown>,
  wrapInArray: boolean,
): unknown => {
  let current: unknown = wrapInArray ? [leaf] : leaf
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index]
    if (segment !== undefined) {
      current = { [segment]: current }
    }
  }
  return current
}

type ArbitraryNode =
  | string
  | number
  | boolean
  | null
  | readonly ArbitraryNode[]
  | { readonly [key: string]: ArbitraryNode }

const NestedNodeSchema: Schema.Schema<ArbitraryNode> = Schema.suspend(() =>
  Schema.Union([
    NestedLeafSchema,
    Schema.Array(NestedNodeSchema).check(Schema.isMaxLength(4)),
    Schema.Record(NestedKeySchema, NestedNodeSchema),
  ]),
)

describe("scrubEvent 落库前脱敏不变量与 PBT", () => {
  it.prop(
    "敏感键在任意嵌套深度与 headers/tags 二元组数组中永不泄漏原文",
    {
      segments: PathSegmentsSchema,
      sensitiveKey: SensitiveKeySchema,
      secret: SecretTokenSchema,
      safeKey: SafeWordSchema,
      wrapInArray: Schema.Boolean,
    },
    ({ segments, sensitiveKey, secret, safeKey, wrapInArray }) => {
      const nested = buildNestedAtPath(
        segments,
        {
          [sensitiveKey]: secret,
          [safeKey]: "plain-value",
        },
        wrapInArray,
      )
      const input: RawEvent = {
        extra: nested,
        request: {
          headers: [
            [sensitiveKey, secret],
            ["X-Safe-Header", "keep-me"],
          ],
        },
        tags: [
          [sensitiveKey, secret],
          ["safe_tag", "keep-tag"],
        ],
      }

      const scrubbed = scrubEvent(input)
      const dumped = JSON.stringify(scrubbed)
      assert.notInclude(dumped, secret, `敏感键 ${sensitiveKey} 对应的原文不应残留在脱敏结果中`)
      assert.include(dumped, "plain-value")
      assert.include(dumped, "keep-me")
      assert.include(dumped, "keep-tag")
    },
  )

  it.prop(
    "随机 Luhn 合法卡号（含不同分隔符）与值级敏感凭据在正文与嵌套对象中永不泄漏",
    {
      secret: SecretTokenSchema,
      body14: CardDigits14Schema,
      separator: CardSeparatorSchema,
      username: SafeWordSchema,
    },
    ({ secret, body14, separator, username }) => {
      const validCard = formatVisa16(body14, luhnCheckDigit(`4${body14}`), separator)
      const jwt = `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI${secret}In0.sig_${secret}`
      const input: RawEvent = {
        extra: {
          bearer: `prefix Bearer ${secret} suffix`,
          jwt,
          card: `paid with ${validCard} ok`,
          url: `postgres://admin:${secret}@db.internal:5432/app`,
          ssn: "tax id 123-45-6789 end",
          posixPath: `/Users/${username}/workspace/app.ts`,
          winPath: `C:\\Users\\${username}\\project\\index.ts`,
        },
      }

      const scrubbed = scrubEvent(input)
      assert.deepStrictEqual(scrubbed.extra, {
        bearer: `prefix Bearer ${REDACTED_TEXT} suffix`,
        jwt: REDACTED_TEXT,
        card: `paid with ${REDACTED_TEXT} ok`,
        url: `postgres://admin:${REDACTED_TEXT}@db.internal:5432/app`,
        ssn: `tax id ${REDACTED_TEXT} end`,
        posixPath: `/Users/${REDACTED_TEXT}/workspace/app.ts`,
        winPath: `C:\\Users\\${REDACTED_TEXT}\\project\\index.ts`,
      })
    },
  )

  it.prop(
    "任意随机 Luhn 非法 16 位数字序列不被误杀为信用卡号",
    {
      body14: CardDigits14Schema,
      offset: NonZeroDigitOffsetSchema,
      separator: CardSeparatorSchema,
    },
    ({ body14, offset, separator }) => {
      const badCheck = (luhnCheckDigit(`4${body14}`) + offset) % 10
      const notACard = formatVisa16(body14, badCheck, separator)
      const scrubbed = scrubEvent({ extra: { orderRef: `ref ${notACard}` } })
      assert.deepStrictEqual(scrubbed.extra, { orderRef: `ref ${notACard}` })
    },
  )

  it.prop(
    "任意随机嵌套结构与含敏感载荷的 RawEvent 满足脱敏幂等性",
    {
      extraTree: Schema.Record(NestedKeySchema, NestedNodeSchema),
      secret: SecretTokenSchema,
      body14: CardDigits14Schema,
      user: SafeWordSchema,
    },
    ({ extraTree, secret, body14, user }) => {
      const card = formatVisa16(body14, luhnCheckDigit(`4${body14}`), "-")
      const input: RawEvent = {
        message: `保留顶层消息 Bearer ${secret}`,
        exception: {
          values: [
            {
              type: "Error",
              value: `保留异常摘要 ${card}`,
              stacktrace: {
                frames: [
                  {
                    filename: "app.ts",
                    abs_path: `/home/${user}/src/app.ts`,
                    function: "run",
                    lineno: 12,
                  },
                ],
              },
            },
          ],
        },
        request: {
          headers: {
            Authorization: `Bearer ${secret}`,
            Cookie: `session=${secret}; theme=dark; csrf_token=${secret}`,
            "User-Agent": `Mozilla/5.0 (/Users/${user})`,
          },
        },
        extra: {
          ...extraTree,
          password: secret,
          pem: `-----BEGIN RSA PRIVATE KEY-----\n${secret}\nSECONDLINE\n-----END RSA PRIVATE KEY-----`,
          iban: "DE89370400440532013000",
          email: "alice@example.com",
          ip: "203.0.113.10",
        },
        debug_meta: {
          images: [{ code_file: `/Users/${user}/dist/app.js`, debug_id: "abc" }],
        },
      }

      const once = scrubEvent(input)
      const twice = scrubEvent(once)
      assert.deepStrictEqual(twice, once, "重复脱敏应完全幂等")
      assert.strictEqual(once.message, input.message, "受保护顶层 message 应保持原样")
      assert.deepStrictEqual(once.debug_meta, input.debug_meta, "受保护 debug_meta 应保持原样")
    },
  )
})

describe("scrubEvent 对齐 Relay @common:filter 的误杀与漏杀边界", () => {
  it("浮点小数中的 16 位数字片段不被误杀为信用卡号", () => {
    const scrubbed = scrubEvent({
      extra: {
        leadingDecimal: "ratio 1.4111111111111111 done",
        trailingDecimal: "ratio 4111111111111111.5 done",
        realCard: "card 4111111111111111 done",
      },
    })
    assert.deepStrictEqual(scrubbed.extra, {
      leadingDecimal: "ratio 1.4111111111111111 done",
      trailingDecimal: "ratio 4111111111111111.5 done",
      realCard: `card ${REDACTED_TEXT} done`,
    })
  })

  it("token 仅按键名命中，不误杀正文中的普通 token 词语", () => {
    const scrubbed = scrubEvent({
      request: {
        headers: [
          ["X-Token", "very-sensitive-1"],
          ["Token", "very-sensitive-2"],
          ["User-Agent", "/Users/alice/browser"],
        ],
      },
      extra: {
        "foo-token-bar": "very-sensitive-3",
        llm: "token count is 42",
      },
    })

    assert.deepStrictEqual(scrubbed.request, {
      headers: [
        ["X-Token", REDACTED_TEXT],
        ["Token", REDACTED_TEXT],
        ["User-Agent", "/Users/alice/browser"],
      ],
    })
    assert.deepStrictEqual(scrubbed.extra, {
      "foo-token-bar": REDACTED_TEXT,
      llm: "token count is 42",
    })
  })

  it("Cookie 与 set-cookie 头（含对象与二元组数组形态）仅替换敏感 cookie 值并保留非敏感项", () => {
    const scrubbed = scrubEvent({
      request: {
        headers: [
          ["Cookie", "theme=dark; sessionid=topsecret123; locale=zh-CN; csrf_token=tok999"],
          ["set-cookie", "connect.sid=abc.def; Path=/; HttpOnly"],
        ],
      },
      extra: {
        cookie: "sentrysid=sidvalue; sidebar=open",
      },
    })

    assert.deepStrictEqual(scrubbed.request, {
      headers: [
        [
          "Cookie",
          `theme=dark; sessionid=${REDACTED_TEXT}; locale=zh-CN; csrf_token=${REDACTED_TEXT}`,
        ],
        ["set-cookie", `connect.sid=${REDACTED_TEXT}; Path=/; HttpOnly`],
      ],
    })
    assert.deepStrictEqual(scrubbed.extra, {
      cookie: `sentrysid=${REDACTED_TEXT}; sidebar=open`,
    })
  })

  it("保留邮箱、IP 与受保护路径，同时脱敏 PEM 正文、IBAN、JWT 空载荷与栈帧 abs_path 用户目录", () => {
    const scrubbed = scrubEvent({
      message: { formatted: "Bearer keep-in-message", template: "Bearer %s" },
      logentry: { formatted: "keep-in-logentry 123-45-6789" },
      user: { email: "ops@example.com", ip_address: "198.51.100.8", username: "ops" },
      debug_meta: {
        images: [
          {
            type: "sourcemap",
            code_file: "/Users/alice/project/dist/app.js",
            debug_id: "91d597eb-dba9-460b-81e9-b412615d42a7",
          },
        ],
      },
      exception: {
        values: [
          {
            type: "Error",
            value: "keep exception value /Users/alice/app.ts",
            stacktrace: {
              frames: [
                {
                  filename: "src/app.ts",
                  abs_path: "/Users/alice/project/src/app.ts",
                  function: "checkout",
                  lineno: 88,
                },
              ],
            },
          },
        ],
      },
      extra: {
        emptyJwt: "eyJhbGciOiJub25lIn0.e30.",
        iban: "account GB29NWBK60161331926819",
        pem: "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN\nBgkqhkiG9w0B\n-----END PRIVATE KEY-----",
      },
    })

    assert.deepStrictEqual(scrubbed.message, {
      formatted: "Bearer keep-in-message",
      template: "Bearer %s",
    })
    assert.deepStrictEqual(scrubbed.logentry, { formatted: "keep-in-logentry 123-45-6789" })
    assert.deepStrictEqual(scrubbed.user, {
      email: "ops@example.com",
      ip_address: "198.51.100.8",
      username: "ops",
    })
    assert.deepStrictEqual(scrubbed.debug_meta, {
      images: [
        {
          type: "sourcemap",
          code_file: "/Users/alice/project/dist/app.js",
          debug_id: "91d597eb-dba9-460b-81e9-b412615d42a7",
        },
      ],
    })
    assert.deepStrictEqual(scrubbed.exception, {
      values: [
        {
          type: "Error",
          value: "keep exception value /Users/alice/app.ts",
          stacktrace: {
            frames: [
              {
                filename: "src/app.ts",
                abs_path: `/Users/${REDACTED_TEXT}/project/src/app.ts`,
                function: "checkout",
                lineno: 88,
              },
            ],
          },
        },
      ],
    })
    assert.deepStrictEqual(scrubbed.extra, {
      emptyJwt: REDACTED_TEXT,
      iban: `account ${REDACTED_TEXT}`,
      pem: `-----BEGIN PRIVATE KEY-----\n${REDACTED_TEXT}\n-----END PRIVATE KEY-----`,
    })
  })

  it("模糊测试回归：超长对抗输入不触发 ReDoS，6000 层嵌套对象不栈溢出且完整脱敏叶子值", () => {
    const pemNoise = "-----BEGIN PRIVATE KEY-----\n".repeat(1800)
    const cardNoise = "4111-".repeat(4000)
    const mixedNoise = `${"4111-".repeat(800)} https://u:p@h/profiles/alice`

    const start = performance.now()
    const scrubbedReDoS = scrubEvent({
      extra: {
        pemNoise,
        pemWithEnd: `${pemNoise}secret-body\n-----END PRIVATE KEY-----`,
        cardNoise,
        mixedNoise,
      },
    })
    const elapsedMs = performance.now() - start
    assert.isBelow(elapsedMs, 2_000, `对抗输入脱敏耗时过长: ${elapsedMs.toFixed(1)}ms`)
    const extra = Option.getOrThrow(
      Schema.decodeUnknownOption(
        Schema.Struct({
          pemNoise: Schema.String,
          pemWithEnd: Schema.String,
          cardNoise: Schema.String,
          mixedNoise: Schema.String,
        }),
      )(scrubbedReDoS.extra),
    )
    assert.strictEqual(extra.pemNoise, pemNoise)
    assert.include(extra.pemWithEnd, REDACTED_TEXT)
    assert.notInclude(extra.pemWithEnd, "secret-body")
    assert.include(extra.mixedNoise, `//u:${REDACTED_TEXT}@`)
    assert.notInclude(extra.mixedNoise, "alice")

    let deep: unknown = "Bearer ultra-deep-token"
    for (let i = 0; i < 6000; i++) deep = { a: deep }
    const scrubbedDeep = scrubEvent({ extra: deep })
    let cursor: unknown = scrubbedDeep.extra
    for (let i = 0; i < 6000; i++) {
      if (typeof cursor !== "object" || cursor === null || !("a" in cursor)) {
        assert.fail(`第 ${String(i)} 层期望含键 a 的对象`)
      }
      cursor = cursor.a
    }
    assert.strictEqual(cursor, `Bearer ${REDACTED_TEXT}`)
  })
})
