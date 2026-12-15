import { assign, setup } from "xstate"

type EmailAuthContext = {
  readonly failure: string | undefined
  readonly recoveryEmail: string
}

type EmailAuthEvent =
  | { readonly type: "CLEAR_FAILURE" }
  | { readonly type: "FAIL"; readonly message: string }
  | { readonly type: "SWITCH_TO_RECOVERY" }
  | { readonly type: "SWITCH_TO_SIGN_IN" }
  | { readonly type: "RECOVERY_SENT"; readonly email: string }

const emailAuthTypes: {
  context?: EmailAuthContext
  events?: EmailAuthEvent
} = {}

export const emailAuthMachine = setup({
  types: emailAuthTypes,
  actions: {
    clearFailure: assign({ failure: undefined }),
    setFailure: assign({
      failure: ({ context, event }) => (event.type === "FAIL" ? event.message : context.failure),
    }),
    setRecoveryEmail: assign({
      recoveryEmail: ({ context, event }) =>
        event.type === "RECOVERY_SENT" ? event.email : context.recoveryEmail,
    }),
    clearRecoveryEmail: assign({ recoveryEmail: "" }),
  },
}).createMachine({
  id: "emailAuth",
  initial: "signIn",
  context: {
    failure: undefined,
    recoveryEmail: "",
  },
  states: {
    signIn: {
      on: {
        CLEAR_FAILURE: { actions: "clearFailure" },
        FAIL: { actions: "setFailure" },
        SWITCH_TO_RECOVERY: {
          actions: "clearFailure",
          target: "recovery.editing",
        },
      },
    },
    recovery: {
      initial: "editing",
      on: {
        SWITCH_TO_SIGN_IN: {
          actions: ["clearFailure", "clearRecoveryEmail"],
          target: "signIn",
        },
      },
      states: {
        editing: {
          on: {
            CLEAR_FAILURE: { actions: "clearFailure" },
            FAIL: { actions: "setFailure" },
            RECOVERY_SENT: {
              actions: ["clearFailure", "setRecoveryEmail"],
              target: "sent",
            },
          },
        },
        sent: {},
      },
    },
  },
})
