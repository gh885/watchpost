import type { EventId } from "@watchpost/events"
import { inTx } from "@watchpost/testing/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { Effect, Option } from "effect"

import type { AlertAction } from "../src/channel/model.ts"
import { AlertStore, NotificationOutbox, type CreateRuleInput } from "../src/db.ts"
import type { AlertRule } from "../src/rule/model.ts"

export const createRule = (
  input: Partial<CreateRuleInput> & { readonly projectId: ProjectId; readonly name: string },
) =>
  Effect.flatMap(AlertStore, (store) =>
    store.createRule({
      projectId: input.projectId,
      name: input.name,
      environment: input.environment ?? Option.none(),
      condition: input.condition ?? { type: "new_issue" },
      throttleSeconds: input.throttleSeconds ?? 0,
      enabled: input.enabled ?? true,
      actions: input.actions ?? [],
    }),
  )

export const webhookAction = (url: string): AlertAction => ({ type: "webhook", url })

export const newIssueRule = (
  projectId: ProjectId,
  name: string,
  url: string,
  options?: {
    readonly throttleSeconds?: number
    readonly enabled?: boolean
    readonly environment?: string
  },
) =>
  createRule({
    projectId,
    name,
    condition: { type: "new_issue" },
    throttleSeconds: options?.throttleSeconds ?? 0,
    enabled: options?.enabled ?? true,
    environment: Option.fromUndefinedOr(options?.environment),
    actions: [webhookAction(url)],
  })

export const claimOnce = Effect.fnUntraced(function* (leaseSeconds?: number) {
  const outbox = yield* NotificationOutbox
  const [first] = yield* outbox.claim(leaseSeconds ?? 60, 1)
  return Option.fromUndefinedOr(first)
})

export const recordHit = (
  rule: AlertRule,
  options: {
    readonly issueId: IssueId
    readonly eventId: EventId
    readonly firedAt: number
    readonly observed?: number
    readonly ruleName?: string
    readonly environment?: string
  },
) =>
  Effect.flatMap(AlertStore, (store) =>
    inTx(
      store.record({
        ruleId: rule.id,
        ruleName: options.ruleName ?? rule.name,
        actions: rule.actions,
        projectId: rule.projectId,
        issueId: options.issueId,
        eventId: options.eventId,
        environment: Option.fromUndefinedOr(options.environment),
        condition: rule.condition,
        observed: options.observed ?? 1,
        firedAt: options.firedAt,
      }),
    ),
  )
