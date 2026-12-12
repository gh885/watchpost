import { toProblem } from "@watchpost/contract"
import type { ClientFailure } from "@watchpost/model"
import { Effect } from "effect"

export const handed =
  <Args, A, E extends ClientFailure, R>(handler: (args: Args) => Effect.Effect<A, E, R>) =>
  (args: Args) =>
    handler(args).pipe(Effect.mapError((failure) => toProblem<E>(failure)))
