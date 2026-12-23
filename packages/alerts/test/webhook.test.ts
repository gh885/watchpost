import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit } from "effect"

import { isPrivateIpAddress } from "../src/channel/ip-address.ts"
import { validateWebhookUrl } from "../src/channel/webhook.ts"

describe("Webhook SSRF 校验", () => {
  it("准确识别私网、回环、链路本地、元数据、IPv4-mapped IPv6 与 NAT64 内网地址", () => {
    const blocked = [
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
    for (const address of blocked) {
      assert.isTrue(isPrivateIpAddress(address), `应拦截私有地址：${address}`)
    }

    const publicAddresses = [
      "1.1.1.1",
      "8.8.8.8",
      "93.184.216.34",
      "172.32.0.1",
      "100.128.0.1",
      "2606:4700:4700::1111",
      "::ffff:8.8.8.8",
      "64:ff9b::8.8.8.8",
    ]
    for (const address of publicAddresses) {
      assert.isFalse(isPrivateIpAddress(address), `不应误拦公网地址：${address}`)
    }
  })

  it.effect("拒绝非法协议、带认证凭据、本地主机名与内网目标，显式放行时允许本地联调", () =>
    Effect.gen(function* () {
      const invalidUrls = [
        "not-a-url",
        "file:///etc/passwd",
        "ftp://example.com/hook",
        "https://user:pass@example.com/hook",
        "http://localhost:8080/hook",
        "http://api.localhost/hook",
        "http://service.internal/hook",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://127.0.0.1:3000/hook",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]:3000/hook",
        "http://[::ffff:127.0.0.1]/hook",
      ]
      for (const target of invalidUrls) {
        const exit = yield* Effect.exit(validateWebhookUrl(target))
        assert.isTrue(Exit.isFailure(exit), `默认策略应拒绝：${target}`)
      }

      const allowed = yield* validateWebhookUrl("https://hooks.example.com/watchpost")
      assert.strictEqual(allowed.hostname, "hooks.example.com")

      const localAllowed = yield* validateWebhookUrl("http://127.0.0.1:3000/webhook", {
        allowPrivateTargets: true,
      })
      assert.strictEqual(localAllowed.hostname, "127.0.0.1")
    }),
  )
})
