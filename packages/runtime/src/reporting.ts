import { Effect, ErrorReporter, Layer } from "effect"

const problemAttributes = (error: Error) => {
  const problem = error as Error & { readonly type?: string; readonly status?: number }
  return {
    ...(problem.type === undefined ? {} : { type: problem.type }),
    ...(problem.status === undefined ? {} : { status: problem.status }),
  }
}

export const problemErrorReporter = Layer.unwrap(
  Effect.map(Effect.context(), (context) =>
    ErrorReporter.layer([
      ErrorReporter.make(({ cause, error }) => {
        const attributes = { name: error.name, ...problemAttributes(error) }
        Effect.runForkWith(context)(Effect.logError(error.message, attributes, cause))
      }),
    ]),
  ),
)
