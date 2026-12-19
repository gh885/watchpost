import { Effect, ErrorReporter, Layer } from "effect"

const problemAttributes = (error: Error) => {
  const problem = error as Error & { readonly type?: string; readonly status?: number }
  const attributes: { type?: string; status?: number } = {}
  if (problem.type !== undefined) attributes.type = problem.type
  if (problem.status !== undefined) attributes.status = problem.status
  return attributes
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
