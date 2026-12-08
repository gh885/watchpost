import { CurrentScopes, Forbidden } from "@watchpost/api"
import type { AuthScope } from "@watchpost/interfaces"
import { Effect } from "effect"

export const requireScope = (scope: AuthScope) =>
  Effect.flatMap(CurrentScopes, (scopes) =>
    scopes.includes(scope)
      ? Effect.void
      : Effect.fail(new Forbidden({ detail: `缺少 scope: ${scope}` })),
  )
