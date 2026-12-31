import { InvalidError } from "@watchpost/failure"
import { Effect, Result } from "effect"

import { isPrivateIpAddress, stripIpv6Brackets } from "./ip-address.ts"
import {
  AlertActionSchema,
  parseAlertWebhookUrl,
  type AlertAction,
  type AlertWebhookUrlProblem,
} from "./model.ts"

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

const WEBHOOK_URL_PROBLEM_MESSAGES: Record<AlertWebhookUrlProblem, string> = {
  Whitespace: "Webhook URL 不能包含空白字符",
  InvalidFormat: "Webhook URL 格式无效",
  UnsupportedProtocol: "Webhook URL 必须使用 http 或 https 协议",
  Credentials: "Webhook URL 不能包含认证凭据",
  MissingHostname: "Webhook URL 缺少主机名",
}

export const parseWebhookUrl = (
  rawUrl: string,
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<URL, InvalidError> =>
  Effect.suspend(() => {
    const parsed = parseAlertWebhookUrl(rawUrl)
    if (Result.isFailure(parsed)) {
      return Effect.fail(new InvalidError({ reason: WEBHOOK_URL_PROBLEM_MESSAGES[parsed.failure] }))
    }
    const url = parsed.success
    const hostname = stripIpv6Brackets(url.hostname)
    if (options?.allowPrivateTargets !== true) {
      if (isBlockedHostname(hostname) || isPrivateIpAddress(hostname)) {
        return Effect.fail(new InvalidError({ reason: "Webhook URL 禁止指向本地或内网地址" }))
      }
    }
    return Effect.succeed(url)
  })

export type ParsedAlertAction =
  | {
      readonly type: "webhook"
      readonly source: Extract<AlertAction, { readonly type: "webhook" }>
      readonly target: URL
    }
  | {
      readonly type: "email"
      readonly source: Extract<AlertAction, { readonly type: "email" }>
    }

export const parseAlertActions = (
  actions: readonly AlertAction[],
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<readonly ParsedAlertAction[], InvalidError> =>
  Effect.forEach(
    actions,
    (action) =>
      AlertActionSchema.match(action, {
        webhook: (target) =>
          parseWebhookUrl(target.url, options).pipe(
            Effect.map((url): ParsedAlertAction => ({
              type: "webhook",
              source: { ...target, url: url.href },
              target: url,
            })),
          ),
        email: (target) => Effect.succeed<ParsedAlertAction>({ type: "email", source: target }),
      }),
    { concurrency: 1 },
  )

export const parseAlertActionSources = (
  actions: readonly AlertAction[],
  options?: { readonly allowPrivateTargets?: boolean },
): Effect.Effect<readonly AlertAction[], InvalidError> =>
  Effect.map(parseAlertActions(actions, options), (parsed) => parsed.map((action) => action.source))
