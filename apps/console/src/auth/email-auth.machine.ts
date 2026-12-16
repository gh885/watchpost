import { assign, setup } from "xstate"

type EmailAuthContext = {
  readonly failure: string | undefined
  readonly recoveryEmail: string
}

type EmailAuthEvent =
  | { readonly type: "CLEAR_FAILURE" | "SWITCH_TO_RECOVERY" | "SWITCH_TO_SIGN_IN" }
  | { readonly type: "FAIL"; readonly message: string }
  | { readonly type: "RECOVERY_SENT"; readonly email: string }

const types: { context?: EmailAuthContext; events?: EmailAuthEvent } = {}
const failureHandlers = {
  CLEAR_FAILURE: { actions: "clearFailure" },
  FAIL: { actions: "setFailure" },
} as const

export const emailAuthMachine = setup({
  types,
  actions: {
    clearFailure: assign({ failure: undefined }),
    setFailure: assign({
      failure: ({ context, event }) => (event.type === "FAIL" ? event.message : context.failure),
    }),
  },
}).createMachine({
  id: "emailAuth",
  initial: "signIn",
  context: { failure: undefined, recoveryEmail: "" },
  states: {
    signIn: {
      on: {
        ...failureHandlers,
        SWITCH_TO_RECOVERY: { actions: "clearFailure", target: "recovery.editing" },
      },
    },
    recovery: {
      initial: "editing",
      on: {
        SWITCH_TO_SIGN_IN: {
          actions: assign({ failure: undefined, recoveryEmail: "" }),
          target: "signIn",
        },
      },
      states: {
        editing: {
          on: {
            ...failureHandlers,
            RECOVERY_SENT: {
              actions: assign({ failure: undefined, recoveryEmail: ({ event }) => event.email }),
              target: "sent",
            },
          },
        },
        sent: {},
      },
    },
  },
})
