import { assert, describe, it } from "@effect/vitest"
import type { RawEvent } from "@watchpost/events/interfaces"
import { Schema } from "effect"

import { REDACTED_TEXT } from "../src/ingest/scrub/regexes.ts"
import { scrubEvent } from "../src/ingest/scrub/scrub.ts"

const SecretTokenSchema = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{12,24}$/u))

const SafeWordSchema = Schema.String.check(Schema.isPattern(/^[a-z]{3,10}$/u))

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

const ValidCreditCardSchema = Schema.Literals([
  "4111111111111111",
  "4111-1111 1111-1111",
  "378282246310005",
  "5500000000000004",
  "6011000990139424",
])

const InvalidLuhnCardSchema = Schema.Literals([
  "4111111111111112",
  "4510944073809921",
  "378282246310006",
])

const serialize = (value: unknown): string => JSON.stringify(value)

describe("scrubEvent 落库前脱敏不变量与 PBT", () => {
  it.prop(
    "敏感键在任意嵌套深度与 headers 二元组数组中永不泄漏原文",
    [SensitiveKeySchema, SecretTokenSchema, SafeWordSchema],
    ([sensitiveKey, secret, safeKey]) => {
      const input: RawEvent = {
        extra: {
          nested: {
            [sensitiveKey]: secret,
            [safeKey]: "plain-value",
          },
          list: [{ [sensitiveKey]: secret }],
        },
        request: {
          headers: [
            [sensitiveKey, secret],
            ["X-Safe-Header", "keep-me"],
          ],
        },
      }

      const scrubbed = scrubEvent(input)
      const dumped = serialize(scrubbed)
      assert.notInclude(dumped, secret, `敏感键 ${sensitiveKey} 对应的原文不应残留在脱敏结果中`)
      assert.include(dumped, "plain-value")
      assert.include(dumped, "keep-me")
    },
  )

  it.prop(
    "值级敏感凭据（Bearer、JWT、Luhn 卡号、URL 密码、SSN、用户路径）在正文与嵌套对象中永不泄漏",
    [SecretTokenSchema, ValidCreditCardSchema, SafeWordSchema],
    ([secret, card, username]) => {
      const jwt = `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI${secret}In0.sig_${secret}`
      const input: RawEvent = {
        extra: {
          bearer: `prefix Bearer ${secret} suffix`,
          jwt,
          card: `paid with ${card} ok`,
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
    "脱敏操作满足幂等性：scrubEvent(scrubEvent(x)) === scrubEvent(x)",
    [SecretTokenSchema, ValidCreditCardSchema, SafeWordSchema],
    ([secret, card, user]) => {
      const input: RawEvent = {
        message: "保留顶层消息 Bearer " + secret,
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
    },
  )

  it.prop("Luhn 校验失败的数字序列不被误杀为信用卡号", [InvalidLuhnCardSchema], ([notACard]) => {
    const scrubbed = scrubEvent({ extra: { orderRef: `ref ${notACard}` } })
    assert.deepStrictEqual(scrubbed.extra, { orderRef: `ref ${notACard}` })
  })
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
})
