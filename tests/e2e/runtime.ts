import { once } from "node:events"
import { createServer as createNetServer } from "node:net"
import { resolve } from "node:path"

import { NodeFileSystem, NodeServices } from "@effect/platform-node"
import { waitUntil } from "@watchpost/testing/effect"
import {
  prepareTemplateDatabase,
  TestDatabase,
  testPostgresLayer,
} from "@watchpost/testing/postgres"
import {
  Context,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  Option,
  References,
  Scope,
  Stream,
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { sendEnvelope } from "../shared/envelope.ts"
import {
  acquireAppStack,
  provisionBaseTenant,
  startWorkersInScope,
  type BaseTenant,
  type ProvisionTenantOptions,
  type WebhookController,
} from "../shared/stack.ts"
import { acquireTargetApp, type TargetAppController } from "./target-app.ts"

const ROOT = resolve(import.meta.dirname, "../..")
const CONSOLE_DIR = resolve(ROOT, "apps/console")
const VP_BIN = resolve(ROOT, "node_modules/vite-plus/bin/vp")

export type Tenant = BaseTenant

const reserveFreePort = async (): Promise<number> => {
  const probe = createNetServer()
  probe.listen(0, "127.0.0.1")
  await once(probe, "listening")
  const address = probe.address()
  probe.close()
  await once(probe, "close")
  if (address === null || typeof address === "string") throw new Error("无法分配空闲端口")
  return address.port
}

const waitForConsoleReady = (consoleUrl: string, readLogs: () => string) =>
  waitUntil(
    `Console 就绪（${consoleUrl}/login）`,
    Effect.promise(async () => {
      try {
        return (await fetch(`${consoleUrl}/login`)).status === 200
          ? Option.some(true)
          : Option.none()
      } catch {
        return Option.none()
      }
    }),
    { timeoutMs: 45_000, intervalMs: 250 },
  ).pipe(
    Effect.catchDefect(() =>
      Effect.die(new Error(`等待 Console 就绪超时（${consoleUrl}/login）：\n${readLogs()}`)),
    ),
  )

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
  }
>()("watchpost/tests/e2e/BrowserRuntime") {}

const buildRuntimeLayer = Layer.effect(
  BrowserRuntime,
  Effect.gen(function* () {
    const db = yield* TestDatabase
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const consolePort = yield* Effect.promise(() => reserveFreePort())
    const consoleUrl = `http://127.0.0.1:${consolePort}`
    const stack = yield* acquireAppStack({ consoleUrl })
    const targetApp = yield* acquireTargetApp

    const consoleLogs: string[] = []
    const proc = yield* spawner
      .spawn(
        ChildProcess.make(
          process.execPath,
          [VP_BIN, "dev", "--host", "127.0.0.1", "--port", String(consolePort), "--strictPort"],
          { cwd: CONSOLE_DIR, env: { VITE_API_BASE_URL: stack.apiUrl }, extendEnv: true },
        ),
      )
      .pipe(Effect.orDie)

    yield* Effect.forkScoped(
      proc.all.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach((line) =>
          Effect.sync(() => {
            consoleLogs.push(line)
            if (consoleLogs.length > 80) consoleLogs.shift()
          }),
        ),
        Effect.ignore,
      ),
    )

    yield* waitForConsoleReady(consoleUrl, () => consoleLogs.join("\n"))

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
    })
  }),
).pipe(Layer.provide(NodeServices.layer))

const suiteLayer = Layer.provideMerge(buildRuntimeLayer, testPostgresLayer).pipe(
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)

export const createE2ERuntime = async () => {
  await Effect.runPromise(prepareTemplateDatabase().pipe(Effect.provide(NodeFileSystem.layer)))
  const runtime = ManagedRuntime.make(suiteLayer)
  const { startTestWorkers, provisionTenant, ...endpoints } = await runtime.runPromise(
    Effect.map(Effect.context<BrowserRuntime>(), (ctx) => Context.get(ctx, BrowserRuntime)),
  )

  return {
    ...endpoints,
    startTestWorkers: async () => {
      const testScope = await runtime.runPromise(startTestWorkers)
      return () => runtime.runPromise(Scope.close(testScope, Exit.void))
    },
    provisionTenant: (options?: ProvisionTenantOptions) =>
      runtime.runPromise(provisionTenant(options)),
    sendEnvelope: (projectId: string, publicKey: string, body: string) =>
      sendEnvelope(endpoints.relayUrl, projectId, publicKey, body),
    dispose: () => runtime.dispose(),
  }
}

export type E2ERuntimeHandle = Awaited<ReturnType<typeof createE2ERuntime>>
