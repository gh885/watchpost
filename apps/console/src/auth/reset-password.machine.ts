import { assign, setup } from "xstate"

export const REDIRECT_SECONDS = 3

type ResetPasswordContext = {
  readonly hasToken: boolean
  readonly remaining: number
  readonly failed: boolean
}

type ResetPasswordEvent =
  | { readonly type: "SUBMIT_START" | "SUCCEEDED" | "INVALID_TOKEN" | "FAILED" }
  | { readonly type: "TOKEN_CHANGED"; readonly hasToken: boolean }

const types: {
  input?: { readonly hasToken: boolean }
  context?: ResetPasswordContext
  events?: ResetPasswordEvent
} = {}

export const resetPasswordMachine = setup({
  types,
  actions: {
    onRedirect: () => {},
    clearFailed: assign({ failed: false }),
    syncToken: assign({
      hasToken: ({ context, event }) =>
        event.type === "TOKEN_CHANGED" ? event.hasToken : context.hasToken,
      failed: false,
    }),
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
      always: [
        { guard: ({ context }) => context.hasToken, target: "editing" },
        { target: "invalidToken" },
      ],
    },
    invalidToken: {
      on: {
        TOKEN_CHANGED: {
          guard: ({ event }) => event.hasToken,
          actions: "syncToken",
          target: "editing",
        },
      },
    },
    editing: {
      on: {
        TOKEN_CHANGED: {
          guard: ({ event }) => !event.hasToken,
          actions: "syncToken",
          target: "invalidToken",
        },
        SUBMIT_START: { actions: "clearFailed", target: "submitting" },
      },
    },
    submitting: {
      on: {
        SUCCEEDED: {
          actions: assign({ remaining: REDIRECT_SECONDS, failed: false }),
          target: "countdown",
        },
        INVALID_TOKEN: { actions: "clearFailed", target: "invalidToken" },
        FAILED: { actions: assign({ failed: true }), target: "editing" },
      },
    },
    countdown: {
      after: {
        1000: [
          {
            guard: ({ context }) => context.remaining <= 1,
            actions: assign({ remaining: 0 }),
            target: "redirecting",
          },
          {
            actions: assign({ remaining: ({ context }) => context.remaining - 1 }),
            target: "countdown",
            reenter: true,
          },
        ],
      },
    },
    redirecting: { entry: "onRedirect", type: "final" },
  },
})
