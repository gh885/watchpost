import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { createServer as createNetServer } from "node:net"
import { resolve } from "node:path"

import { NodeHttpClient, NodeHttpServer, NodeServices } from "@effect/platform-node"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { AUTH_SCOPE_VALUES } from "@watchpost/identity"
import {
  identityLayer,
  membershipStoreLayer,
  organizationStoreLayer,
  provisionIdentity,
  provisionToken,
  tokenStoreLayer,
  userTokenStoreLayer,
} from "@watchpost/identity/db"
import { passwordResetNotifier } from "@watchpost/identity/service"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import {
  dsnOf,
  OrganizationIdSchema,
  ProjectIdSchema,
  ProjectSlugSchema,
  TeamIdSchema,
  type OrganizationId,
  type ProjectId,
  type ProjectSlug,
  type TeamId,
} from "@watchpost/projects"
import {
  configureProject,
  projectKeyStoreLayer,
  projectStoreLayer,
  provisionProject,
} from "@watchpost/projects/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import {
  prepareTemplateDatabase,
  TestDatabase,
  testPostgresLayer,
  type TestPostgresServices,
} from "@watchpost/testing/postgres"
import { apiRoutes as apiAppRoutes } from "api/api"
import { artifactRoutes } from "api/artifacts"
import { authRoutes } from "api/auth"
import { authorization } from "api/authorization"
import { authProviders, eventRetention } from "api/config"
import { pageSize } from "api/pagination"
import { reporting as apiReporting } from "api/reporting"
import {
  Context,
  Duration,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  Option,
  Redacted,
  References,
  Schema,
  Scope,
  Stream,
} from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpMiddleware, HttpRouter, HttpServer } from "effect/http"
import type { NetAddress } from "effect/net"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { apiRoutes as relayApiRoutes } from "relay/api"
import { buildMiddleware as buildRelayMiddleware } from "relay/middleware"
import { alertConsumer } from "worker/alert-consumer"
import { consumer } from "worker/consumer"
import { deliveryConsumer } from "worker/delivery-consumer"
import { EventManager } from "worker/event-manager"

import { acquireTargetApp, type TargetAppController } from "./target-app.ts"

const WORKSPACE_ROOT = resolve(import.meta.dirname, "../..")
const CONSOLE_DIR = resolve(WORKSPACE_ROOT, "apps/console")
const VP_BIN = resolve(WORKSPACE_ROOT, "node_modules/vite-plus/bin/vp")

const AUTH_SECRET = Redacted.make("watchpost-playwright-e2e-test-secret-0123456789")
const RELAY_MAX_BODY_BYTES = BigInt(1024 * 1024)
const ARTIFACTS_RETENTION_DAYS = 30
const EVENT_RETENTION_DAYS = 30
const DEFAULT_PAGE_SIZE = 25
const CONSOLE_READY_TIMEOUT_MS = 45_000
const CONSOLE_POLL_INTERVAL_MS = 250

export type WebhookRequest = {
  readonly method: string
  readonly path: string
  readonly headers: Readonly<Record<string, string | undefined>>
  readonly body: string
}

export type WebhookController = {
  readonly url: string
  readonly received: () => readonly WebhookRequest[]
  readonly enqueueStatuses: (statuses: readonly number[]) => void
  readonly reset: () => void
}

export type Tenant = {
  readonly email: string
  readonly password: string
  readonly organizationId: OrganizationId
  readonly organizationSlug: ProjectSlug
  readonly teamId: TeamId
  readonly projectId: ProjectId
  readonly projectSlug: ProjectSlug
  readonly publicKey: string
  readonly dsn: string
  readonly token: string
}

export type ProvisionTenantOptions = {
  readonly organizationSlug?: string
  readonly projectId?: string
  readonly projectSlug?: string
  readonly projectRoot?: string
  readonly eventQuotaPerHour?: number
}

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const tcpUrlOf = (address: NetAddress.SocketAddress): string => {
  if (address._tag !== "InetAddressV4" && address._tag !== "InetAddressV6") {
    throw new Error(`预期 TCP 地址，实际收到：${address._tag}`)
  }
  return `http://127.0.0.1:${address.port}`
}

const reserveFreePort = (): Promise<number> =>
  new Promise((resolvePort, rejectPort) => {
    const probe = createNetServer()
    probe.on("error", rejectPort)
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address()
      if (address === null || typeof address === "string") {
        probe.close()
        rejectPort(new Error("无法分配空闲端口"))
        return
      }
      const { port } = address
      probe.close((closeError) => {
        if (closeError !== undefined) {
          rejectPort(closeError)
          return
        }
        resolvePort(port)
      })
    })
  })

const readIncomingBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = []
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk)
    })
    request.on("end", () => {
      resolveBody(Buffer.concat(chunks).toString("utf8"))
    })
    request.on("error", rejectBody)
  })

const normalizeHeaders = (
  headers: IncomingMessage["headers"],
): Readonly<Record<string, string | undefined>> =>
  Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key.toLowerCase(),
      Array.isArray(value) ? value.join(", ") : value,
    ]),
  )

const acquireWebhookController = Effect.acquireRelease(
  Effect.promise(
    () =>
      new Promise<{
        readonly close: () => Promise<void>
        readonly controller: WebhookController
      }>((resolveServer, rejectServer) => {
        const requests: WebhookRequest[] = []
        const statuses: number[] = []
        const server = createServer((request: IncomingMessage, response: ServerResponse) => {
          void readIncomingBody(request)
            .then((body) => {
              requests.push({
                method: request.method ?? "GET",
                path: request.url ?? "/",
                headers: normalizeHeaders(request.headers),
                body,
              })
              const status = statuses.shift() ?? 200
              response.statusCode = status
              response.setHeader("content-type", "application/json")
              response.end(stringifyJson({ ok: status >= 200 && status < 300 }))
              return undefined
            })
            .catch(() => {
              response.statusCode = 500
              response.end()
            })
        })
        server.on("error", rejectServer)
        server.listen(0, "127.0.0.1", () => {
          const address = server.address()
          if (address === null || typeof address === "string") {
            rejectServer(new Error("无法获取本地 webhook 测试端口"))
            return
          }
          const url = `http://127.0.0.1:${address.port}/webhook`
          resolveServer({
            controller: {
              url,
              received: () => [...requests],
              enqueueStatuses: (next) => {
                statuses.push(...next)
              },
              reset: () => {
                requests.length = 0
                statuses.length = 0
              },
            },
            close: () =>
              new Promise<void>((done) => {
                server.closeAllConnections()
                server.close(() => {
                  done()
                })
              }),
          })
        })
      }),
  ),
  (handle) => Effect.promise(() => handle.close()).pipe(Effect.ignore),
).pipe(Effect.map((handle) => handle.controller))

const waitForConsoleReady = Effect.fnUntraced(function* (
  consoleUrl: string,
  readLogs: () => string,
) {
  const maxSteps = Math.ceil(CONSOLE_READY_TIMEOUT_MS / CONSOLE_POLL_INTERVAL_MS)
  for (let step = 0; step < maxSteps; step += 1) {
    const ok = yield* Effect.promise(async () => {
      try {
        const response = await fetch(`${consoleUrl}/login`)
        return response.status === 200
      } catch {
        return false
      }
    })
    if (ok) return undefined
    yield* Effect.sleep(Duration.millis(CONSOLE_POLL_INTERVAL_MS))
  }
  return yield* Effect.die(
    new Error(`等待 Console 就绪超时（${consoleUrl}/login）：\n${readLogs()}`),
  )
})

const cryptoLayer = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

const sharedDomainLayer = Layer.provideMerge(
  Layer.mergeAll(
    eventStoreLayer,
    issueStoreLayer(events),
    actionLogLayer,
    alertStoreLayer,
    notificationOutboxLayer,
    ingestQueueLayer,
    outcomeStoreLayer,
    releaseStoreLayer,
    projectStoreLayer,
    artifactStoreLayer({ retentionDays: ARTIFACTS_RETENTION_DAYS }),
    tokenStoreLayer,
    userTokenStoreLayer,
    membershipStoreLayer,
    organizationStoreLayer,
    passwordResetNotifier(() => Effect.void),
  ),
  cryptoLayer,
)

type BrowserRuntimeService = {
  readonly consoleUrl: string
  readonly apiUrl: string
  readonly relayUrl: string
  readonly webhook: WebhookController
  readonly targetApp: TargetAppController
  readonly startTestWorkers: Effect.Effect<Scope.Closeable>
  readonly provisionTenant: (options?: ProvisionTenantOptions) => Effect.Effect<Tenant>
}

class BrowserRuntime extends Context.Service<BrowserRuntime, BrowserRuntimeService>()(
  "watchpost/tests/e2e/BrowserRuntime",
) {}

const buildRuntimeLayer = Layer.effect(
  BrowserRuntime,
  Effect.gen(function* () {
    const baseContext = yield* Effect.context<
      TestPostgresServices | Layer.Success<typeof sharedDomainLayer> | EventManager
    >()
    const db = yield* TestDatabase
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

    const consolePort = yield* Effect.promise(() => reserveFreePort())
    const consoleUrl = `http://127.0.0.1:${consolePort}`

    const relayServer = yield* NodeHttpServer.make(() => createServer(), {
      host: "127.0.0.1",
      port: 0,
      gracefulShutdownTimeout: "1 second",
    })
    const apiServer = yield* NodeHttpServer.make(() => createServer(), {
      host: "127.0.0.1",
      port: 0,
      gracefulShutdownTimeout: "1 second",
    })
    const relayUrl = tcpUrlOf(relayServer.address)
    const apiUrl = tcpUrlOf(apiServer.address)
    const webhook = yield* acquireWebhookController
    const targetApp = yield* acquireTargetApp

    const relayServeLayer = HttpRouter.serve(relayApiRoutes, {
      middleware: buildRelayMiddleware(RELAY_MAX_BODY_BYTES),
    }).pipe(
      Layer.provide(Layer.succeed(HttpServer.HttpServer, relayServer)),
      Layer.provide(NodeHttpServer.layerHttpServices),
      Layer.provide(Layer.succeedContext(baseContext)),
    )
    yield* Layer.build(relayServeLayer)

    const apiIdentityLayer = identityLayer({
      secret: AUTH_SECRET,
      baseUrl: apiUrl,
      consoleUrl,
      trustedOrigins: [apiUrl, consoleUrl],
    })
    const apiServeLayer = HttpRouter.serve(
      Layer.mergeAll(apiAppRoutes, authRoutes, artifactRoutes),
      {
        middleware: (app) =>
          app.pipe(
            HttpMiddleware.cors({ allowedOrigins: [apiUrl, consoleUrl], credentials: true }),
          ),
      },
    ).pipe(
      Layer.provide(apiReporting),
      Layer.provide(pageSize(DEFAULT_PAGE_SIZE)),
      Layer.provide(authProviders([])),
      Layer.provide(eventRetention(EVENT_RETENTION_DAYS)),
      Layer.provide(authorization),
      Layer.provide(apiIdentityLayer),
      Layer.provide(projectKeyStoreLayer({ ingestUrl: relayUrl })),
      Layer.provide(Layer.succeed(HttpServer.HttpServer, apiServer)),
      Layer.provide(NodeHttpServer.layerHttpServices),
      Layer.provide(Layer.succeedContext(baseContext)),
    )
    yield* Layer.build(apiServeLayer)

    const consoleLogs: string[] = []
    const consoleProcess = yield* spawner
      .spawn(
        ChildProcess.make(
          process.execPath,
          [VP_BIN, "dev", "--host", "127.0.0.1", "--port", String(consolePort), "--strictPort"],
          {
            cwd: CONSOLE_DIR,
            env: { VITE_API_BASE_URL: apiUrl },
            extendEnv: true,
          },
        ),
      )
      .pipe(Effect.orDie)

    yield* Effect.forkScoped(
      consoleProcess.all.pipe(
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

    const startTestWorkers: Effect.Effect<Scope.Closeable> = Effect.gen(function* () {
      yield* db.truncate
      webhook.reset()

      const testScope = yield* Scope.make()
      const ingestLayer = consumer({
        concurrency: 2,
        leaseSeconds: 30,
        maxAttempts: 3,
        pollMilliseconds: 30,
        retryBackoffCapSeconds: 10,
      }).pipe(Layer.provide(Layer.succeedContext(baseContext)))
      yield* Layer.buildWithScope(ingestLayer, testScope)

      const alertLayer = alertConsumer({ pollMilliseconds: 50 }).pipe(
        Layer.provide(Layer.succeedContext(baseContext)),
      )
      yield* Effect.forkIn(Layer.launch(alertLayer), testScope)

      const deliveryLayer = deliveryConsumer({
        pollMilliseconds: 50,
        maxAttempts: 3,
      }).pipe(
        Layer.provide(NodeHttpClient.layerFetch),
        Layer.provide(Layer.succeedContext(baseContext)),
      )
      yield* Effect.forkIn(Layer.launch(deliveryLayer), testScope)

      return testScope
    })

    const provisionTenant = Effect.fnUntraced(function* (options?: ProvisionTenantOptions) {
      const organizationSlug = yield* Schema.decodeEffect(ProjectSlugSchema)(
        options?.organizationSlug ?? "acme",
      )
      const teamSlug = yield* Schema.decodeEffect(ProjectSlugSchema)("core")
      const projectSlug = yield* Schema.decodeEffect(ProjectSlugSchema)(
        options?.projectSlug ?? "web",
      )
      const projectId = yield* Schema.decodeEffect(ProjectIdSchema)(options?.projectId ?? "101")
      const email = `owner@${organizationSlug}.test`
      const password = "WatchpostTestPassword!123"

      const provisionedIdentity = yield* provisionIdentity({
        email,
        organization: organizationSlug,
        team: teamSlug,
        password: Option.some(password),
        secret: AUTH_SECRET,
        baseUrl: apiUrl,
        trustedOrigins: [apiUrl, consoleUrl],
      }).pipe(Effect.provideContext(baseContext))

      const organizationId = yield* Schema.decodeEffect(OrganizationIdSchema)(
        provisionedIdentity.organizationId,
      )
      const teamId = yield* Schema.decodeEffect(TeamIdSchema)(provisionedIdentity.teamId)

      const provisionedProject = yield* provisionProject({
        projectId,
        organizationId,
        slug: projectSlug,
        teamIds: [teamId],
        projectRoot: Option.fromUndefinedOr(options?.projectRoot),
      }).pipe(Effect.provideContext(baseContext))

      if (options?.eventQuotaPerHour !== undefined) {
        yield* configureProject({
          projectId,
          projectRoot: Option.fromUndefinedOr(options.projectRoot),
          eventQuotaPerHour: Option.some(options.eventQuotaPerHour),
        }).pipe(Effect.provideContext(baseContext))
      }

      const provisionedToken = yield* provisionToken({
        name: "e2e-owner-token",
        email: Option.some(email),
        organization: Option.none(),
        scopes: [...AUTH_SCOPE_VALUES],
        projectIds: [projectId],
        expiresInDays: Option.none(),
      }).pipe(Effect.provideContext(baseContext))

      return {
        email,
        password,
        organizationId,
        organizationSlug,
        teamId,
        projectId,
        projectSlug,
        publicKey: provisionedProject.publicKey,
        dsn: dsnOf(relayUrl, { projectId, publicKey: provisionedProject.publicKey }),
        token: provisionedToken.token,
      } satisfies Tenant
    }, Effect.orDie)

    return BrowserRuntime.of({
      consoleUrl,
      apiUrl,
      relayUrl,
      webhook,
      targetApp,
      startTestWorkers,
      provisionTenant,
    })
  }),
).pipe(
  Layer.provide(NodeServices.layer),
  Layer.provide(NodeHttpServer.layerHttpServices),
  Layer.provide(EventManager.layer),
  Layer.provideMerge(sharedDomainLayer),
)

const suiteLayer = Layer.provideMerge(buildRuntimeLayer, testPostgresLayer).pipe(
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)

export type E2ERuntimeHandle = {
  readonly consoleUrl: string
  readonly apiUrl: string
  readonly relayUrl: string
  readonly webhook: WebhookController
  readonly targetApp: TargetAppController
  readonly startTestWorkers: () => Promise<() => Promise<void>>
  readonly provisionTenant: (options?: ProvisionTenantOptions) => Promise<Tenant>
  readonly sendEnvelope: (
    projectId: string,
    publicKey: string,
    body: string,
  ) => Promise<{ readonly status: number; readonly headers: Headers; readonly text: string }>
  readonly dispose: () => Promise<void>
}

export const createE2ERuntime = async (): Promise<E2ERuntimeHandle> => {
  await Effect.runPromise(prepareTemplateDatabase())
  const runtime = ManagedRuntime.make(suiteLayer)
  const service = await runtime.runPromise(
    Effect.map(Effect.context<BrowserRuntime>(), (context) => Context.get(context, BrowserRuntime)),
  )

  return {
    consoleUrl: service.consoleUrl,
    apiUrl: service.apiUrl,
    relayUrl: service.relayUrl,
    webhook: service.webhook,
    targetApp: service.targetApp,
    startTestWorkers: async () => {
      const testScope = await runtime.runPromise(service.startTestWorkers)
      return () => runtime.runPromise(Scope.close(testScope, Exit.void))
    },
    provisionTenant: (options) => runtime.runPromise(service.provisionTenant(options)),
    sendEnvelope: async (projectId, publicKey, body) => {
      const response = await fetch(`${service.relayUrl}/api/${projectId}/envelope/`, {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${publicKey}`,
        },
        body,
      })
      const text = await response.text()
      return { status: response.status, headers: response.headers, text }
    },
    dispose: () => runtime.dispose(),
  }
}
