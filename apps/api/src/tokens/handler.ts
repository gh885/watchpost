import { type CreateTokenArgs, type RevokeTokenArgs } from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import { UserTokenStore } from "@watchpost/identity/service"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"

import { teamAccess } from "../auth/access.ts"
import { requireSessionOnly } from "../auth/session.ts"

const assertProjects = Effect.fn("tokens.assertProjects")(function* (
  userId: string,
  projectIds: CreateTokenArgs["payload"]["projectIds"],
) {
  const projects = yield* ProjectStore
  for (const projectId of projectIds ?? []) {
    const access = yield* teamAccess(userId, yield* projects.get(projectId))
    if ("denied" in access) return false
  }
  return true
})

export const listTokens = Effect.fn("tokens.list")(function* () {
  const session = yield* requireSessionOnly()
  const store = yield* UserTokenStore
  return { tokens: yield* store.list(session.userId) }
})

export const createToken = Effect.fn("tokens.create")(function* ({ payload }: CreateTokenArgs) {
  const session = yield* requireSessionOnly()
  if (!(yield* assertProjects(session.userId, payload.projectIds))) {
    return yield* new DeniedError({ detail: "不在项目所属团队" })
  }
  const store = yield* UserTokenStore
  return yield* store.create({
    userId: session.userId,
    name: Option.fromUndefinedOr(payload.name),
    scopes: payload.scopes,
    projectIds: payload.projectIds ?? [],
    expiresInDays: Option.fromUndefinedOr(payload.expiresInDays),
  })
})

export const revokeToken = Effect.fn("tokens.revoke")(function* ({ params }: RevokeTokenArgs) {
  const session = yield* requireSessionOnly()
  const store = yield* UserTokenStore
  yield* Effect.annotateCurrentSpan({ tokenId: params.tokenId })
  return {
    deleted: yield* store.revoke(session.userId, params.tokenId),
  }
})
