import { CurrentScopes, Forbidden } from "@watchpost/contract"
import type { AuthScope } from "@watchpost/identity"
import { Effect } from "effect"

export const requireScope = (scope: AuthScope) =>
  Effect.flatMap(CurrentScopes, (scopes) =>
    scopes.includes(scope)
      ? Effect.void
      : Effect.fail(new Forbidden({ detail: `缺少 scope: ${scope}` })),
  )
