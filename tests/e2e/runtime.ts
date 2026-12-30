import { TestDatabase, testPostgresLayer } from "@watchpost/testing/postgres"
import { Context, Effect, Exit, Layer, ManagedRuntime, References, Scope } from "effect"

import { sendEnvelope } from "../shared/envelope.ts"
import {
  acquireAppStack,
  backdateActionLogPastCommitWindow,
  provisionBaseTenant,
  startWorkersInScope,
  type BaseTenant,
  type ProvisionTenantOptions,
  type WebhookController,
} from "../shared/stack.ts"
import { acquireStaticConsole } from "./console-dist.ts"
import { acquireTargetApp, type TargetAppController } from "./target-app.ts"

export type Tenant = BaseTenant

class BrowserRuntime extends Context.Service<
  BrowserRuntime,
  {
    readonly consoleUrl: string
    readonly apiUrl: string
    readonly relayUrl: string
    readonly webhook: WebhookController
    readonly targetApp: TargetAppController
    readonly startTestWorkers: Effect.Effect<Scope.Closeable>
    readonly provisionTenant: (options?: ProvisionTenantOptions) => Effect.Effect<Tenant>
    readonly backdateActionLogPastCommitWindow: Effect.Effect<void>
  }
>()("watchpost/tests/e2e/BrowserRuntime") {}

const buildRuntimeLayer = Layer.effect(
  BrowserRuntime,
  Effect.gen(function* () {
    const db = yield* TestDatabase
    const staticConsole = yield* acquireStaticConsole
    const consoleUrl = staticConsole.url
    const stack = yield* acquireAppStack({ consoleUrl })
    yield* staticConsole.bindApiUrl(stack.apiUrl)
    const targetApp = yield* acquireTargetApp

    return BrowserRuntime.of({
      consoleUrl,
      apiUrl: stack.apiUrl,
      relayUrl: stack.relayUrl,
      webhook: stack.webhook,
      targetApp,
      startTestWorkers: Effect.gen(function* () {
        yield* db.truncate
        stack.webhook.reset()
        const testScope = yield* Scope.make()
        yield* startWorkersInScope(stack.context, testScope)
        return testScope
      }),
      provisionTenant: (options) => provisionBaseTenant(stack, options),
      backdateActionLogPastCommitWindow: backdateActionLogPastCommitWindow.pipe(
        Effect.provideContext(stack.context),
      ),
    })
  }),
)

const suiteLayer = Layer.provideMerge(buildRuntimeLayer, testPostgresLayer).pipe(
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)

export const createE2ERuntime = async () => {
  const runtime = ManagedRuntime.make(suiteLayer)
  try {
    const {
      startTestWorkers,
      provisionTenant,
      backdateActionLogPastCommitWindow: backdate,
      ...endpoints
    } = await runtime.runPromise(BrowserRuntime.use(Effect.succeed))

    return {
      ...endpoints,
      startTestWorkers: async () => {
        const testScope = await runtime.runPromise(startTestWorkers)
        return () => runtime.runPromise(Scope.close(testScope, Exit.void))
      },
      provisionTenant: (options?: ProvisionTenantOptions) =>
        runtime.runPromise(provisionTenant(options)),
      backdateActionLogPastCommitWindow: () => runtime.runPromise(backdate),
      sendEnvelope: (projectId: string, publicKey: string, body: string) =>
        sendEnvelope(endpoints.relayUrl, projectId, publicKey, body),
      dispose: () => runtime.dispose(),
    }
  } catch (error) {
    await runtime.dispose()
    throw error
  }
}

export type E2ERuntimeHandle = Awaited<ReturnType<typeof createE2ERuntime>>
