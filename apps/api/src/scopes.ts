import { CurrentScopes, Forbidden } from "@watchpost/api"
import type { AuthScope } from "@watchpost/interfaces"
import { Effect } from "effect"

export const requireScope = (scope: AuthScope) =>
  Effect.gen(function* () {
    const scopes = yield* CurrentScopes
    if (!scopes.includes(scope)) return yield* new Forbidden({ detail: `缺少 scope: ${scope}` })
  })
