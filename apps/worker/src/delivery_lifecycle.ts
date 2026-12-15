import { Effect, Option } from "effect"
import { assign, initialTransition, setup, transition } from "xstate"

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

type DeliveryLifecycleContext = DeliveryPolicy & {
  readonly retryAfterSeconds: Option.Option<number>
}

type DeliveryLifecycleEvent =
  | { readonly type: "SUCCEEDED" }
  | { readonly type: "FAILED"; readonly retryable: boolean }
  | { readonly type: "SETTLED" }
  | { readonly type: "LEASE_LOST" }

const deliveryLifecycleTypes: {
  input?: DeliveryPolicy
  context?: DeliveryLifecycleContext
  events?: DeliveryLifecycleEvent
} = {}

export const deliveryLifecycleMachine = setup({
  types: deliveryLifecycleTypes,
  guards: {
    isOverBudget: ({ context }) => context.attempts > context.maxAttempts,
    canRetry: ({ context, event }) =>
      event.type === "FAILED" && event.retryable && context.attempts < context.maxAttempts,
  },
  actions: {
    computeBackoff: assign({
      retryAfterSeconds: ({ context }) =>
        Option.some(Math.min(context.backoffCapSeconds, 2 ** context.attempts)),
    }),
    clearBackoff: assign({
      retryAfterSeconds: () => Option.none<number>(),
    }),
  },
}).createMachine({
  id: "deliveryLifecycle",
  initial: "checkingBudget",
  context: ({ input }) => ({
    attempts: input.attempts,
    maxAttempts: input.maxAttempts,
    backoffCapSeconds: input.backoffCapSeconds,
    retryAfterSeconds: Option.none(),
  }),
  states: {
    checkingBudget: {
      always: [{ guard: "isOverBudget", target: "settlingExhausted" }, { target: "executing" }],
    },
    settlingExhausted: {
      on: {
        SETTLED: { target: "exhausted" },
        LEASE_LOST: { target: "leaseLost" },
      },
    },
    executing: {
      on: {
        SUCCEEDED: { target: "settlingComplete" },
        FAILED: [
          { guard: "canRetry", target: "settlingRetry", actions: "computeBackoff" },
          { target: "settlingFailed", actions: "clearBackoff" },
        ],
      },
    },
    settlingComplete: {
      on: {
        SETTLED: { target: "completed" },
        LEASE_LOST: { target: "leaseLost" },
      },
    },
    settlingRetry: {
      on: {
        SETTLED: { target: "retried" },
        LEASE_LOST: { target: "leaseLost" },
      },
    },
    settlingFailed: {
      on: {
        SETTLED: { target: "failed" },
        LEASE_LOST: { target: "leaseLost" },
      },
    },
    completed: { type: "final" },
    retried: { type: "final" },
    failed: { type: "final" },
    exhausted: { type: "final" },
    leaseLost: { type: "final" },
  },
})

export const runDeliveryLifecycle = Effect.fnUntraced(function* <
  A,
  F,
  E1,
  R1,
  E2,
  R2,
  E3,
  R3,
  E4,
  R4,
>(input: {
  readonly policy: DeliveryPolicy
  readonly execute: Effect.Effect<DeliveryExecution<A, F>, E1, R1>
  readonly exhaust: Effect.Effect<boolean, E2, R2>
  readonly complete: (value: A) => Effect.Effect<boolean, E3, R3>
  readonly fail: (failure: F, retryAfter: Option.Option<number>) => Effect.Effect<boolean, E4, R4>
}): Effect.fn.Return<DeliveryOutcome<A, F>, E1 | E2 | E3 | E4, R1 | R2 | R3 | R4> {
  const [initial] = initialTransition(deliveryLifecycleMachine, input.policy)
  const settle = (current: typeof initial, settled: boolean) =>
    transition(deliveryLifecycleMachine, current, {
      type: settled ? "SETTLED" : "LEASE_LOST",
    })[0]

  if (initial.value === "settlingExhausted") {
    const done = settle(initial, yield* input.exhaust)
    return done.value === "exhausted" ? { kind: "exhausted" } : { kind: "lease_lost" }
  }

  const execution = yield* input.execute

  if (execution.kind === "succeeded") {
    const [settling] = transition(deliveryLifecycleMachine, initial, { type: "SUCCEEDED" })
    const done = settle(settling, yield* input.complete(execution.value))
    return done.value === "completed"
      ? { kind: "completed", value: execution.value }
      : { kind: "lease_lost" }
  }

  const [settling] = transition(deliveryLifecycleMachine, initial, {
    type: "FAILED",
    retryable: execution.retryable,
  })
  const done = settle(
    settling,
    yield* input.fail(execution.failure, settling.context.retryAfterSeconds),
  )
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
