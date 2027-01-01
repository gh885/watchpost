import {
  DefectError,
  failureFromRecord,
  FailureSchema,
  TimeoutError,
  type Failure,
  type FailureCode,
} from "@watchpost/failure"
import { Cause, Duration, Effect, Option, Schema } from "effect"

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

const LEASE_TIMEOUT_RATIO = 0.8

const decodeFailure = Schema.decodeUnknownOption(FailureSchema)

const failureOf = (error: unknown): Failure =>
  Option.getOrElse(Option.map(decodeFailure(error), failureFromRecord), () => DEFECT_FAILURE)

export const runWithLeaseTimeout = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  options: {
    readonly leaseSeconds: number
    readonly timeoutReason: string
    readonly errorMessage: string
    readonly logContext: Record<string, unknown>
  },
) =>
  effect.pipe(
    Effect.map((value): DeliveryExecution<A, Failure> => ({
      kind: "succeeded",
      value,
    })),
    Effect.timeoutOrElse({
      duration: Duration.seconds(options.leaseSeconds * LEASE_TIMEOUT_RATIO),
      orElse: () => Effect.fail(new TimeoutError({ reason: options.timeoutReason })),
    }),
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
