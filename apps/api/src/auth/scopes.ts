import { CurrentProject, CurrentScopes } from "@watchpost/contract"
import { DeniedError, NotFoundError } from "@watchpost/failure"
import type { AuthScope } from "@watchpost/identity"
import { Effect, Option } from "effect"

export const assertScope = (scopes: readonly AuthScope[], scope: AuthScope) =>
  scopes.includes(scope)
    ? Effect.void
    : Effect.fail(new DeniedError({ detail: `缺少 scope: ${scope}` }))

const requireScope = (scope: AuthScope) => CurrentScopes.use((scopes) => assertScope(scopes, scope))

export const requireProject = Effect.fnUntraced(function* (scope: AuthScope) {
  yield* requireScope(scope)
  return yield* CurrentProject
})

export const requireFound = Effect.fnUntraced(function* <A, E, R>(
  effect: Effect.Effect<Option.Option<A>, E, R>,
  detail?: string,
) {
  const found = yield* effect
  if (Option.isNone(found)) {
    return yield* detail === undefined ? new NotFoundError() : new NotFoundError({ detail })
  }
  return found.value
})
