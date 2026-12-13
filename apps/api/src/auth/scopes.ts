import { CurrentScopes } from "@watchpost/contract"
import { DeniedError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import { Effect } from "effect"

export const requireScope = (scope: AuthScope) =>
  CurrentScopes.use((scopes) =>
    scopes.includes(scope)
      ? Effect.void
      : Effect.fail(new DeniedError({ detail: `缺少 scope: ${scope}` })),
  )
