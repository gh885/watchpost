import { asClientFailure, toProblem } from "@watchpost/contract"
import { type ClientFailure, DatabaseError, LeaseLostError } from "@watchpost/model"
import { Effect } from "effect"
import { SqlError } from "effect/sql/SqlError"

export const handed =
  <Args, A, E extends ClientFailure, R>(handler: (args: Args) => Effect.Effect<A, E, R>) =>
  (args: Args) =>
    handler(args).pipe(Effect.mapError((failure) => toProblem<E>(failure)))

const internalOf = (failure: LeaseLostError | SqlError): LeaseLostError | DatabaseError =>
  failure instanceof LeaseLostError ? failure : new DatabaseError({})

export const storeFailure = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.catchIf(
    effect,
    (error): error is Extract<E, LeaseLostError | SqlError> =>
      error instanceof LeaseLostError || error instanceof SqlError,
    (failure) => Effect.fail(asClientFailure(internalOf(failure))),
  )
