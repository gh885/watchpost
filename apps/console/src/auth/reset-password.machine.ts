import { assign, setup } from "xstate"

export const REDIRECT_SECONDS = 3

type ResetPasswordInput = {
  readonly hasToken: boolean
}

type ResetPasswordContext = {
  readonly hasToken: boolean
  readonly remaining: number
  readonly failed: boolean
}

type ResetPasswordEvent =
  | { readonly type: "SUBMIT_START" }
  | { readonly type: "SUCCEEDED" }
  | { readonly type: "INVALID_TOKEN" }
  | { readonly type: "FAILED" }
  | { readonly type: "TOKEN_CHANGED"; readonly hasToken: boolean }

const resetPasswordTypes: {
  input?: ResetPasswordInput
  context?: ResetPasswordContext
  events?: ResetPasswordEvent
} = {}

export const resetPasswordMachine = setup({
  types: resetPasswordTypes,
  guards: {
    hasInitialToken: ({ context }) => context.hasToken,
    eventHasToken: ({ event }) => event.type === "TOKEN_CHANGED" && event.hasToken,
    eventMissingToken: ({ event }) => event.type === "TOKEN_CHANGED" && !event.hasToken,
    isLastSecond: ({ context }) => context.remaining <= 1,
  },
  actions: {
    onRedirect: () => {},
    clearFailed: assign({ failed: false }),
    markFailed: assign({ failed: true }),
    syncHasToken: assign({
      hasToken: ({ context, event }) =>
        event.type === "TOKEN_CHANGED" ? event.hasToken : context.hasToken,
    }),
    resetCountdown: assign({ remaining: REDIRECT_SECONDS, failed: false }),
    decrementRemaining: assign({ remaining: ({ context }) => context.remaining - 1 }),
    zeroRemaining: assign({ remaining: 0 }),
  },
}).createMachine({
  id: "resetPassword",
  initial: "checking",
  context: ({ input }) => ({
    hasToken: input.hasToken,
    remaining: REDIRECT_SECONDS,
    failed: false,
  }),
  states: {
    checking: {
      always: [{ guard: "hasInitialToken", target: "editing" }, { target: "invalidToken" }],
    },
    invalidToken: {
      on: {
        TOKEN_CHANGED: {
          guard: "eventHasToken",
          actions: ["syncHasToken", "clearFailed"],
          target: "editing",
        },
      },
    },
    editing: {
      on: {
        TOKEN_CHANGED: {
          guard: "eventMissingToken",
          actions: ["syncHasToken", "clearFailed"],
          target: "invalidToken",
        },
        SUBMIT_START: {
          actions: "clearFailed",
          target: "submitting",
        },
      },
    },
    submitting: {
      on: {
        SUCCEEDED: {
          actions: "resetCountdown",
          target: "countdown",
        },
        INVALID_TOKEN: {
          actions: "clearFailed",
          target: "invalidToken",
        },
        FAILED: {
          actions: "markFailed",
          target: "editing",
        },
      },
    },
    countdown: {
      after: {
        1000: [
          { guard: "isLastSecond", actions: "zeroRemaining", target: "redirecting" },
          { actions: "decrementRemaining", target: "countdown", reenter: true },
        ],
      },
    },
    redirecting: {
      entry: "onRedirect",
      type: "final",
    },
  },
})
