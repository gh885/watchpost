import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"

import { isPrivateIpAddress } from "../src/channel/ip-address.ts"
import { validateWebhookUrl } from "../src/channel/webhook.ts"

const BLOCKED_ADDRESSES = [
  "0.0.0.0",
  "10.0.0.1",
  "100.64.0.1",
  "127.0.0.1",
  "169.254.169.254",
  "172.16.0.1",
  "172.31.255.254",
  "192.168.1.1",
  "198.18.0.1",
  "224.0.0.1",
  "::1",
  "::",
  "::ffff:127.0.0.1",
  "::ffff:169.254.169.254",
  "[::ffff:10.0.0.5]",
  "fc00::1",
  "fd12:3456:789a::1",
  "fe80::1%eth0",
  "ff02::1",
  "2001:db8::1",
  "64:ff9b::10.0.0.1",
]

const PUBLIC_ADDRESSES = [
  "1.1.1.1",
  "8.8.8.8",
  "93.184.216.34",
  "172.32.0.1",
  "100.128.0.1",
  "2606:4700:4700::1111",
  "::ffff:8.8.8.8",
  "64:ff9b::8.8.8.8",
]

const failureOf = (url: string) => validateWebhookUrl(url).pipe(Effect.flip)

describe("isPrivateIpAddress 地址分类", () => {
  it.each(BLOCKED_ADDRESSES)("判定为非公网：%s", (address) => {
    assert.isTrue(isPrivateIpAddress(address))
  })

  it.each(PUBLIC_ADDRESSES)("放行公网地址：%s", (address) => {
    assert.isFalse(isPrivateIpAddress(address))
  })
})

describe("validateWebhookUrl 校验", () => {
  it.effect("无法解析时报格式无效", () =>
    Effect.gen(function* () {
      const error = yield* failureOf("not-a-url")
      assert.strictEqual(error.reason, "Webhook URL 格式无效")
    }),
  )

  it.effect("拒绝非 http/https 协议", () =>
    Effect.gen(function* () {
      for (const url of ["file:///etc/passwd", "ftp://example.com/hook"]) {
        const error = yield* failureOf(url)
        assert.strictEqual(error.reason, "Webhook URL 必须使用 http 或 https 协议")
      }
    }),
  )

  it.effect("拒绝带认证凭据的地址", () =>
    Effect.gen(function* () {
      const error = yield* failureOf("https://user:pass@example.com/hook")
      assert.strictEqual(error.reason, "Webhook URL 不能包含认证凭据")
    }),
  )

  it.effect("默认拒绝本地与内网地址", () =>
    Effect.gen(function* () {
      for (const url of [
        "http://localhost:8080/hook",
        "http://api.localhost/hook",
        "http://service.internal/hook",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://127.0.0.1:3000/hook",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]:3000/hook",
        "http://[::ffff:127.0.0.1]/hook",
      ]) {
        const error = yield* failureOf(url)
        assert.strictEqual(error.reason, "Webhook URL 禁止指向本地或内网地址")
      }
    }),
  )

  it.effect("公网地址通过并返回解析结果", () =>
    Effect.gen(function* () {
      const result = yield* validateWebhookUrl("https://hooks.example.com/watchpost")
      assert.strictEqual(result.hostname, "hooks.example.com")
      assert.strictEqual(result.protocol, "https:")
    }),
  )

  it.effect("显式允许时放行本地地址", () =>
    Effect.gen(function* () {
      const result = yield* validateWebhookUrl("http://127.0.0.1:3000/webhook", {
        allowPrivateTargets: true,
      })
      assert.strictEqual(result.hostname, "127.0.0.1")
    }),
  )
})
