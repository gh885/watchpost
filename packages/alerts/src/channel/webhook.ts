import { InvalidError } from "@watchpost/failure"
import { Effect } from "effect"

import { isPrivateIpAddress, stripIpv6Brackets } from "./ip-address.ts"
import { AlertActionSchema, type AlertAction } from "./model.ts"

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
])

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".arpa"]

const isBlockedHostname = (hostname: string): boolean => {
  const lowered = hostname.toLowerCase()
  const lower = lowered.endsWith(".") ? lowered.slice(0, -1) : lowered
  if (lower === "" || BLOCKED_HOSTNAMES.has(lower)) return true
  return BLOCKED_SUFFIXES.some((suffix) => lower.endsWith(suffix))
}

export const validateWebhookUrl = (
  rawUrl: string,
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<URL, InvalidError> =>
  Effect.suspend(() => {
    const parsed = URL.parse(rawUrl)
    if (parsed === null) {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 格式无效" }))
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 必须使用 http 或 https 协议" }))
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return Effect.fail(new InvalidError({ reason: "Webhook URL 不能包含认证凭据" }))
    }
    const hostname = stripIpv6Brackets(parsed.hostname)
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

export const validateAlertActions = (
  actions: readonly AlertAction[],
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<void, InvalidError> =>
  Effect.forEach(
    actions,
    (action) =>
      AlertActionSchema.match(action, {
        webhook: (target) => validateWebhookUrl(target.url, options).pipe(Effect.asVoid),
        email: () => Effect.void,
      }),
    { concurrency: 1, discard: true },
  )
