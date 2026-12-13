import { type CreateTokenArgs, type RevokeTokenArgs } from "@watchpost/contract"
import { MembershipStore, UserTokenStore } from "@watchpost/identity"
import { DeniedError } from "@watchpost/model"
import { ProjectStore } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { requireSessionOnly } from "../auth/session.ts"
import { handed } from "../http/problem.ts"

const assertProjects = Effect.fn("api.assertTokenProjects")(function* (
  userId: string,
  projectIds: CreateTokenArgs["payload"]["projectIds"],
) {
  const projects = yield* ProjectStore
  const memberships = yield* MembershipStore
  for (const projectId of projectIds ?? []) {
    const project = yield* projects.get(projectId)
    const role = yield* memberships.role(project.organizationId, userId)
    if (Option.isNone(role)) return false
    if (role.value !== "owner" && role.value !== "manager") {
      if (project.teamIds.length === 0) return false
      const teams = yield* memberships.teams(userId, project.teamIds)
      if (teams.size === 0) return false
    }
  }
  return true
})

export const listTokens = handed(
  Effect.fn("api.listTokens")(function* () {
    const session = yield* requireSessionOnly()
    const store = yield* UserTokenStore
    return { tokens: yield* store.list(session.userId) }
  }),
)

export const createToken = handed(
  Effect.fn("api.createToken")(function* ({ payload }: CreateTokenArgs) {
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
  }),
)

export const revokeToken = handed(
  Effect.fn("api.revokeToken")(function* ({ params }: RevokeTokenArgs) {
    const session = yield* requireSessionOnly()
    const store = yield* UserTokenStore
    return {
      deleted: yield* store.revoke(session.userId, params.tokenId),
    }
  }),
)
