import { toProblem } from "@watchpost/contract"
import type { ClientFailure } from "@watchpost/model"
import { Effect } from "effect"

export const handleFailure = <A, E extends ClientFailure, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.mapError(effect, toProblem<E>)
