import { Effect, ErrorReporter, Layer, type LogLevel, References } from "effect"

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

export const launchWithConfig = <C extends { readonly logLevel: LogLevel.LogLevel }, E, R, LE, LR>(
  loadConfig: Effect.Effect<C, E, R>,
  buildLayer: (config: C) => Layer.Layer<never, LE, LR>,
) =>
  Effect.flatMap(loadConfig, (config) =>
    Layer.launch(buildLayer(config)).pipe(
      Effect.provideService(References.MinimumLogLevel, config.logLevel),
    ),
  )
