import type { AuditAction, AuditTargetType } from "@watchpost/audit"
import type { Session } from "@watchpost/identity"
import { users } from "@watchpost/identity/db/schema"
import type { Identity } from "@watchpost/identity/service"
import { Db, atDatabase } from "@watchpost/postgres"
import { OrganizationIdSchema } from "@watchpost/projects"
import { eq } from "drizzle-orm"
import { Effect, Option, Predicate, Schema } from "effect"

import { recordAudit, sessionActor, type AuditActor } from "../audit/record.ts"

const decodeOrganizationId = Schema.decodeUnknownOption(OrganizationIdSchema)

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  Predicate.isObject(value) ? value : undefined

const text = (value: unknown, key: string): string | undefined => {
  const field = asRecord(value)?.[key]
  return typeof field === "string" && field !== "" ? field : undefined
}

const nested = (value: unknown, key: string): unknown => asRecord(value)?.[key]

const readJson = (source: Request | Response) =>
  Effect.tryPromise({
    try: () => source.clone().json(),
    catch: () => undefined,
  }).pipe(Effect.orElseSucceed(() => undefined))

const endpointOf = (request: Request): string | undefined => {
  if (request.method !== "POST") return undefined
  const match = /\/organization\/([a-z-]+)\/?$/u.exec(new URL(request.url).pathname)
  return match?.[1]
}

export type CapturedAuthAudit = {
  readonly endpoint: string
  readonly body: unknown
  readonly session: Option.Option<Session>
}

export const captureAuthAudit = (identity: Identity["Service"], request: Request) =>
  Effect.gen(function* () {
    const endpoint = endpointOf(request)
    if (endpoint === undefined) return Option.none<CapturedAuthAudit>()
    const body = yield* readJson(request)
    const session = yield* identity.session(request.headers)
    return Option.some({ endpoint, body, session })
  })

const activeOrganizationId = (session: Option.Option<Session>) =>
  Option.getOrUndefined(Option.flatMap(session, (value) => value.activeOrganizationId))

type AuditDraft = {
  readonly organizationId: string | undefined
  readonly action: AuditAction
  readonly targetType?: AuditTargetType | undefined
  readonly targetId?: string | undefined
  readonly targetLabel?: string | undefined
  readonly targetUserId?: string | undefined
}

type DraftContext = {
  readonly body: unknown
  readonly response: unknown
  readonly activeOrg: string | undefined
  readonly invitation: unknown
  readonly member: unknown
}

type DraftBuilder = (context: DraftContext) => AuditDraft

const firstText = (...values: readonly (string | undefined)[]) =>
  values.find((value) => value !== undefined)

const organizationCreate: DraftBuilder = ({ response }) => ({
  organizationId: text(response, "id"),
  action: "organization.create",
  targetType: "organization",
  targetId: text(response, "id"),
  targetLabel: text(response, "name") ?? text(response, "slug"),
})

const organizationUpdate: DraftBuilder = ({ body, response, activeOrg }) => ({
  organizationId: firstText(text(body, "organizationId"), text(response, "id"), activeOrg),
  action: "organization.edit",
  targetType: "organization",
  targetId: text(response, "id"),
  targetLabel: text(response, "name") ?? text(response, "slug"),
})

const organizationDelete: DraftBuilder = ({ body, activeOrg }) => ({
  organizationId: firstText(text(body, "organizationId"), activeOrg),
  action: "organization.delete",
  targetType: "organization",
  targetId: firstText(text(body, "organizationId"), activeOrg),
})

const memberInvite: DraftBuilder = ({ body, response, activeOrg }) => ({
  organizationId: firstText(
    text(response, "organizationId"),
    text(body, "organizationId"),
    activeOrg,
  ),
  action: "member.invite",
  targetType: "member",
  targetId: text(response, "id"),
  targetLabel: text(response, "email") ?? text(body, "email"),
})

const invitationAccept: DraftBuilder = ({ invitation, member }) => ({
  organizationId: text(invitation, "organizationId"),
  action: "member.add",
  targetType: "member",
  targetId: text(member, "id") ?? text(member, "userId"),
  targetLabel: text(invitation, "email") ?? text(member, "userId"),
})

const invitationReject: DraftBuilder = ({ invitation }) => ({
  organizationId: text(invitation, "organizationId"),
  action: "invitation.reject",
  targetType: "member",
  targetId: text(invitation, "id"),
  targetLabel: text(invitation, "email"),
})

const invitationCancel: DraftBuilder = ({ response }) => ({
  organizationId: text(response, "organizationId"),
  action: "invitation.cancel",
  targetType: "member",
  targetId: text(response, "id"),
  targetLabel: text(response, "email"),
})

const memberRemove: DraftBuilder = ({ body, activeOrg, member }) => {
  const target = text(body, "memberIdOrEmail")
  return {
    organizationId: firstText(
      text(member, "organizationId"),
      text(body, "organizationId"),
      activeOrg,
    ),
    action: "member.remove",
    targetType: "member",
    targetId: text(member, "id") ?? target,
    targetLabel: target?.includes("@") === true ? target : undefined,
    targetUserId: text(member, "userId"),
  }
}

const memberLeave: DraftBuilder = ({ body, response }) => ({
  organizationId: firstText(text(response, "organizationId"), text(body, "organizationId")),
  action: "member.remove",
  targetType: "member",
  targetId: text(response, "userId"),
  targetUserId: text(response, "userId"),
})

const memberRoleUpdate: DraftBuilder = ({ body, activeOrg, member }) => {
  const userId = text(member, "userId")
  return {
    organizationId: firstText(
      text(member, "organizationId"),
      text(body, "organizationId"),
      activeOrg,
    ),
    action: "member.edit",
    targetType: "member",
    targetId: userId ?? text(body, "memberId"),
    targetUserId: userId,
  }
}

const teamCreate: DraftBuilder = ({ body, response, activeOrg }) => ({
  organizationId: firstText(
    text(response, "organizationId"),
    text(body, "organizationId"),
    activeOrg,
  ),
  action: "team.create",
  targetType: "team",
  targetId: text(response, "id"),
  targetLabel: text(response, "name") ?? text(body, "name"),
})

const teamUpdate: DraftBuilder = ({ body, response, activeOrg }) => {
  const data = nested(body, "data")
  return {
    organizationId: firstText(
      text(response, "organizationId"),
      text(data, "organizationId"),
      activeOrg,
    ),
    action: "team.edit",
    targetType: "team",
    targetId: text(response, "id") ?? text(body, "teamId"),
    targetLabel: text(response, "name") ?? text(data, "name"),
  }
}

const teamRemove: DraftBuilder = ({ body, activeOrg }) => ({
  organizationId: firstText(text(body, "organizationId"), activeOrg),
  action: "team.delete",
  targetType: "team",
  targetId: text(body, "teamId"),
  targetLabel: text(body, "teamId"),
})

const teamMemberAdd: DraftBuilder = ({ body, response, activeOrg }) => {
  const userId = firstText(text(body, "userId"), text(response, "userId"))
  return {
    organizationId: firstText(text(body, "organizationId"), activeOrg),
    action: "teamMember.add",
    targetType: "member",
    targetId: userId,
    targetUserId: userId,
  }
}

const teamMemberRemove: DraftBuilder = ({ body, activeOrg }) => ({
  organizationId: firstText(text(body, "organizationId"), activeOrg),
  action: "teamMember.remove",
  targetType: "member",
  targetId: text(body, "userId"),
  targetUserId: text(body, "userId"),
})

const draftBuilders: Record<string, DraftBuilder> = {
  create: organizationCreate,
  update: organizationUpdate,
  delete: organizationDelete,
  "invite-member": memberInvite,
  "accept-invitation": invitationAccept,
  "reject-invitation": invitationReject,
  "cancel-invitation": invitationCancel,
  "remove-member": memberRemove,
  leave: memberLeave,
  "update-member-role": memberRoleUpdate,
  "create-team": teamCreate,
  "update-team": teamUpdate,
  "remove-team": teamRemove,
  "add-team-member": teamMemberAdd,
  "remove-team-member": teamMemberRemove,
}

const draftOf = (
  endpoint: string,
  body: unknown,
  response: unknown,
  session: Option.Option<Session>,
): AuditDraft | undefined =>
  draftBuilders[endpoint]?.({
    body,
    response,
    activeOrg: activeOrganizationId(session),
    invitation: nested(response, "invitation") ?? response,
    member: nested(response, "member"),
  })

const emailOf = (userId: string) =>
  Effect.gen(function* () {
    const db = yield* Db
    const [row] = yield* db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .pipe(atDatabase)
    return row?.email ?? userId
  })

const actorOf = (session: Option.Option<Session>): AuditActor =>
  Option.match(session, {
    onNone: () => ({ type: "system", id: Option.none(), label: "system" }),
    onSome: sessionActor,
  })

export const recordAuthAudit = (captured: CapturedAuthAudit, response: Response) =>
  Effect.gen(function* () {
    if (!response.ok) return
    const responseBody = yield* readJson(response)
    const draft = draftOf(captured.endpoint, captured.body, responseBody, captured.session)
    if (draft === undefined) return
    const organizationId =
      draft.organizationId === undefined
        ? Option.none()
        : decodeOrganizationId(draft.organizationId)
    if (Option.isNone(organizationId)) return
    const targetLabel =
      draft.targetLabel ??
      (draft.targetUserId === undefined ? undefined : yield* emailOf(draft.targetUserId))
    yield* recordAudit({
      organizationId: organizationId.value,
      actor: actorOf(captured.session),
      action: draft.action,
      targetType: draft.targetType,
      targetId: draft.targetId,
      targetLabel,
    })
  })
