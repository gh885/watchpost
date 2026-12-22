import { InvalidError } from "@watchpost/failure"
import { Effect } from "effect"

import { isPrivateIpAddress } from "./ip-address.ts"

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
])

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".arpa"]

const isBlockedHostname = (hostname: string): boolean => {
  const lower = hostname.toLowerCase().replace(/\.$/u, "")
  if (lower === "" || BLOCKED_HOSTNAMES.has(lower)) return true
  return BLOCKED_SUFFIXES.some((suffix) => lower.endsWith(suffix))
}

export const validateWebhookUrl = (
  rawUrl: string,
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<URL, InvalidError> =>
  Effect.suspend(() => {
    let parsed: URL
    try {
      parsed = new URL(rawUrl)
    } catch {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 格式无效" }))
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 必须使用 http 或 https 协议" }))
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 不能包含认证凭据" }))
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/gu, "")
    if (hostname === "") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 缺少主机名" }))
    }
    if (options?.allowPrivateTargets !== true) {
      if (isBlockedHostname(hostname) || isPrivateIpAddress(hostname)) {
        return Effect.fail(new InvalidError({ reason: "Webhook URL 禁止指向本地或内网地址" }))
      }
    }
    return Effect.succeed(parsed)
  })
