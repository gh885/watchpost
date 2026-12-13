import { Effect, ErrorReporter, Layer } from "effect"

type ProblemLike = { readonly type: string; readonly status: number }

const isProblem = (error: Error): error is Error & ProblemLike =>
  "type" in error && "status" in error

const attributesOf = (error: Error) => ({
  name: error.name,
  ...(isProblem(error) ? { type: error.type, status: error.status } : {}),
})

export const reporting = Layer.unwrap(
  Effect.gen(function* () {
    const context = yield* Effect.context()
    return ErrorReporter.layer([
      ErrorReporter.make(({ cause, error }) => {
        Effect.runForkWith(context)(Effect.logError(error.message, attributesOf(error), cause))
      }),
    ])
  }),
)
