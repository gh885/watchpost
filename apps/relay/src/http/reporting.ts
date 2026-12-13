import { type Context, Effect, ErrorReporter } from "effect"

const attributesOf = (error: Error) => {
  const problem = error as Error & { readonly type?: string; readonly status?: number }
  return {
    name: error.name,
    ...(problem.type === undefined ? {} : { type: problem.type }),
    ...(problem.status === undefined ? {} : { status: problem.status }),
  }
}

export const reporting = (context: Context.Context<never>) =>
  ErrorReporter.make(({ cause, error }) => {
    Effect.runForkWith(context)(Effect.logError(error.message, attributesOf(error), cause))
  })
