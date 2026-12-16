import { api } from "@watchpost/contract"
import { UserTokenStore } from "@watchpost/identity/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireProjectsTeamAccess } from "../auth/access.ts"
import { requireSessionOnly } from "../auth/session.ts"

export const tokensHandlers = HttpApiBuilder.group(api, "tokens", (handlers) =>
  Effect.gen(function* () {
    const store = yield* UserTokenStore

    return handlers.handleAll({
      listTokens: Effect.fn("tokens.list")(function* () {
        const session = yield* requireSessionOnly()
        return { tokens: yield* store.list(session.userId) }
      }),
      createToken: Effect.fn("tokens.create")(function* ({ payload }) {
        const session = yield* requireSessionOnly()
        yield* requireProjectsTeamAccess(
          session.userId,
          payload.projectIds ?? [],
          "不在项目所属团队",
        )
        return yield* store.create({
          userId: session.userId,
          name: Option.fromUndefinedOr(payload.name),
          scopes: payload.scopes,
          projectIds: payload.projectIds ?? [],
          expiresInDays: Option.fromUndefinedOr(payload.expiresInDays),
        })
      }),
      revokeToken: Effect.fn("tokens.revoke")(function* ({ params }) {
        const session = yield* requireSessionOnly()
        yield* Effect.annotateCurrentSpan({ tokenId: params.tokenId })
        return { deleted: yield* store.revoke(session.userId, params.tokenId) }
      }),
    })
  }),
)
