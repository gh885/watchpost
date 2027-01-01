import { Effect, Option } from "effect"
import {
  assertEvent,
  assign,
  initialTransition,
  setup,
  transition,
  type SnapshotFrom,
} from "xstate"

export type DeliveryPolicy = {
  readonly attempts: number
  readonly maxAttempts: number
  readonly backoffCapSeconds: number
}

export type DeliveryExecution<A, F> =
  | { readonly kind: "succeeded"; readonly value: A }
  | { readonly kind: "failed"; readonly failure: F; readonly retryable: boolean }

export type DeliveryOutcome<A, F> =
  | { readonly kind: "completed"; readonly value: A }
  | { readonly kind: "retried"; readonly failure: F; readonly retryAfterSeconds: number }
  | { readonly kind: "failed"; readonly failure: F }
  | { readonly kind: "exhausted" }
  | { readonly kind: "lease_lost" }

const settling = <T extends "exhausted" | "completed" | "retried" | "failed">(target: T) =>
  ({ on: { SETTLED: { target }, LEASE_LOST: { target: "leaseLost" } } }) as const

const deliveryLifecycleTypes: {
  input?: DeliveryPolicy
  context?: DeliveryPolicy & { readonly retryAfterSeconds: Option.Option<number> }
  events?:
    | { readonly type: "SUCCEEDED" }
    | { readonly type: "FAILED"; readonly retryable: boolean }
    | { readonly type: "SETTLED" }
    | { readonly type: "LEASE_LOST" }
} = {}

export const deliveryLifecycleMachine = setup({
  types: deliveryLifecycleTypes,
  guards: {
    isOverBudget: ({ context }) => context.attempts > context.maxAttempts,
    canRetry: ({ context, event }) => {
      assertEvent(event, "FAILED")
      return event.retryable && context.attempts < context.maxAttempts
    },
  },
  actions: {
    computeBackoff: assign({
      retryAfterSeconds: ({ context }) =>
        Option.some(Math.min(context.backoffCapSeconds, 2 ** context.attempts)),
    }),
    clearBackoff: assign({ retryAfterSeconds: () => Option.none<number>() }),
  },
}).createMachine({
  id: "deliveryLifecycle",
  initial: "checkingBudget",
  context: ({ input }) => ({ ...input, retryAfterSeconds: Option.none() }),
  states: {
    checkingBudget: {
      always: [{ guard: "isOverBudget", target: "settlingExhausted" }, { target: "executing" }],
    },
    settlingExhausted: settling("exhausted"),
    executing: {
      on: {
        SUCCEEDED: { target: "settlingComplete" },
        FAILED: [
          { guard: "canRetry", target: "settlingRetry", actions: "computeBackoff" },
          { target: "settlingFailed", actions: "clearBackoff" },
        ],
      },
    },
    settlingComplete: settling("completed"),
    settlingRetry: settling("retried"),
    settlingFailed: settling("failed"),
    completed: { type: "final" },
    retried: { type: "final" },
    failed: { type: "final" },
    exhausted: { type: "final" },
    leaseLost: { type: "final" },
  },
})

type LifecycleSnapshot = SnapshotFrom<typeof deliveryLifecycleMachine>

const settleTransition = (current: LifecycleSnapshot, settled: boolean) =>
  transition(deliveryLifecycleMachine, current, { type: settled ? "SETTLED" : "LEASE_LOST" })[0]

export const runDeliveryLifecycle = Effect.fnUntraced(function* <
  A,
  F,
  E,
  R,
  EE = never,
  ER = never,
>(input: {
  readonly policy: DeliveryPolicy
  readonly execute: Effect.Effect<DeliveryExecution<A, F>, EE, ER>
  readonly exhaust: Effect.Effect<boolean, E, R>
  readonly complete: (value: A) => Effect.Effect<boolean, E, R>
  readonly fail: (failure: F, retryAfter: Option.Option<number>) => Effect.Effect<boolean, E, R>
}): Effect.fn.Return<DeliveryOutcome<A, F>, E | EE, R | ER> {
  const [initial] = initialTransition(deliveryLifecycleMachine, input.policy)
  if (initial.value === "settlingExhausted") {
    const exhausted = yield* input.exhaust
    const done = settleTransition(initial, exhausted)
    return done.value === "exhausted" ? { kind: "exhausted" } : { kind: "lease_lost" }
  }

  const execution = yield* input.execute
  if (execution.kind === "succeeded") {
    const [next] = transition(deliveryLifecycleMachine, initial, { type: "SUCCEEDED" })
    const completed = yield* input.complete(execution.value)
    const done = settleTransition(next, completed)
    return done.value === "completed"
      ? { kind: "completed", value: execution.value }
      : { kind: "lease_lost" }
  }

  const [next] = transition(deliveryLifecycleMachine, initial, {
    type: "FAILED",
    retryable: execution.retryable,
  })
  const settled = yield* input.fail(execution.failure, next.context.retryAfterSeconds)
  const done = settleTransition(next, settled)
  if (done.value === "leaseLost") return { kind: "lease_lost" }
  if (done.value === "retried" && Option.isSome(done.context.retryAfterSeconds)) {
    return {
      kind: "retried",
      failure: execution.failure,
      retryAfterSeconds: done.context.retryAfterSeconds.value,
    }
  }
  return { kind: "failed", failure: execution.failure }
})
