import {
  DefectError,
  failureFromRecord,
  FailureSchema,
  type Failure,
  type FailureCode,
} from "@watchpost/failure"
import { Cause, Effect, Option, Schema } from "effect"

import type { DeliveryExecution } from "../queue/delivery-lifecycle.ts"

const DEFECT_FAILURE: Failure = new DefectError()

const RETRYABLE: Record<FailureCode, boolean> = {
  Unauthenticated: false,
  Denied: false,
  Invalid: false,
  TooLarge: false,
  NotFound: false,
  Corrupt: false,
  Unavailable: true,
  TimeoutError: true,
  Defect: false,
}

const decodeFailure = Schema.decodeUnknownOption(FailureSchema)

const failureOf = (error: unknown): Failure =>
  Option.getOrElse(Option.map(decodeFailure(error), failureFromRecord), () => DEFECT_FAILURE)

export const runIngest = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  options: {
    readonly errorMessage: string
    readonly logContext: Record<string, unknown>
  },
) =>
  effect.pipe(
    Effect.map((value): DeliveryExecution<A, Failure> => ({
      kind: "succeeded",
      value,
    })),
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) => {
        const failure = Option.getOrElse(
          Option.map(Cause.findErrorOption(cause), failureOf),
          () => DEFECT_FAILURE,
        )
        return Effect.logError(
          options.errorMessage,
          { ...options.logContext, failure },
          cause,
        ).pipe(
          Effect.as<DeliveryExecution<A, Failure>>({
            kind: "failed",
            failure,
            retryable: RETRYABLE[failure.code],
          }),
        )
      },
    ),
  )
