import type { AuditAction, AuditActorType, AuditTargetType } from "@watchpost/audit"
import { AuditLogStore } from "@watchpost/audit/db"
import { CurrentActor, CurrentActorLabel, CurrentOrganization } from "@watchpost/contract"
import type { Session } from "@watchpost/identity"
import type { OrganizationId } from "@watchpost/wire"
import { Effect, Option } from "effect"

export type AuditActor = {
  readonly type: AuditActorType
  readonly id: Option.Option<string>
  readonly label: string
}

const actorOf = (actor: string, label: string): AuditActor => {
  if (actor.startsWith("user:")) {
    return { type: "user", id: Option.some(actor.slice(5)), label }
  }
  if (actor.startsWith("token:")) {
    return { type: "token", id: Option.some(actor.slice(6)), label }
  }
  return { type: "system", id: Option.none(), label }
}

export const sessionActor = (session: Pick<Session, "userId" | "email">): AuditActor => ({
  type: "user",
  id: Option.some(session.userId),
  label: session.email,
})

export const currentAuditContext = Effect.gen(function* () {
  const organizationId = yield* CurrentOrganization
  const actor = yield* CurrentActor
  const label = yield* CurrentActorLabel
  return { organizationId, actor: actorOf(actor, label) }
})

export type AuditChange = {
  readonly organizationId: OrganizationId
  readonly actor: AuditActor
  readonly action: AuditAction
  readonly targetType?: AuditTargetType | undefined
  readonly targetId?: string | undefined
  readonly targetLabel?: string | undefined
}

export const recordAudit = Effect.fn("audit.record")(function* (change: AuditChange) {
  const store = yield* AuditLogStore
  yield* store.record({
    organizationId: change.organizationId,
    actorType: change.actor.type,
    actorId: change.actor.id,
    actorLabel: change.actor.label,
    action: change.action,
    targetType: Option.fromUndefinedOr(change.targetType),
    targetId: Option.fromUndefinedOr(change.targetId),
    targetLabel: Option.fromUndefinedOr(change.targetLabel),
  })
})
