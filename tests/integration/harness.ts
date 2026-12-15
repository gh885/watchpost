import { createServer, type IncomingMessage, type ServerResponse } from "node:http"

import { NodeHttpClient, NodeHttpServer } from "@effect/platform-node"
import { layer as vitestLayer, type Vitest } from "@effect/vitest"
import {
  alertStoreLayer as alertsPostgres,
  notificationOutboxLayer as alertOutbox,
} from "@watchpost/alerts/db"
import { artifactStoreLayer as artifactsPostgres } from "@watchpost/artifacts/db"
import { eventStoreLayer as eventStorePostgres } from "@watchpost/eventstore/db"
import { events as eventTable } from "@watchpost/eventstore/db/schema"
import { AUTH_SCOPE_VALUES } from "@watchpost/identity"
import {
  identityLayer,
  membershipStoreLayer as membershipStore,
  organizationStoreLayer as organizationStore,
  provisionIdentity,
  provisionToken,
  tokenStoreLayer as tokenStore,
  userTokenStoreLayer as userTokenStore,
} from "@watchpost/identity/db"
import { passwordResetNotifier } from "@watchpost/identity/service"
import {
  ingestQueueLayer as inboxPostgres,
  outcomeStoreLayer as outcomesPostgres,
} from "@watchpost/inbox/db"
import {
  actionLogLayer as actionsPostgres,
  issueStoreLayer as issueStorePostgres,
} from "@watchpost/issues/db"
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
  projectKeyStoreLayer as projectKeysStore,
  projectStoreLayer as projectsPostgres,
  provisionProject,
} from "@watchpost/projects/db"
import { releaseStoreLayer as releasesPostgres } from "@watchpost/releases/db"
import {
  cleanDatabaseLayer,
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
import { Context, Duration, Effect, Layer, Option, Redacted, References, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpMiddleware, HttpRouter, HttpServer } from "effect/http"
import type { NetAddress } from "effect/net"
import { apiRoutes as relayApiRoutes } from "relay/api"
import { buildMiddleware as buildRelayMiddleware } from "relay/middleware"
import { alertConsumer } from "worker/alert-consumer"
import { consumer } from "worker/consumer"
import { deliveryConsumer } from "worker/delivery-consumer"
import { EventManager } from "worker/event-manager"

const AUTH_SECRET = Redacted.make("watchpost-e2e-integration-test-secret-0123456789")
const RELAY_MAX_BODY_BYTES = BigInt(1024 * 1024)
const ARTIFACTS_RETENTION_DAYS = 30
const EVENT_RETENTION_DAYS = 30
const DEFAULT_PAGE_SIZE = 25

type WebhookRequest = {
  readonly method: string
  readonly path: string
  readonly headers: Readonly<Record<string, string | undefined>>
  readonly body: string
}

type WebhookController = {
  readonly url: string
  readonly received: () => readonly WebhookRequest[]
  readonly enqueueStatuses: (statuses: readonly number[]) => void
  readonly reset: () => void
}

type Tenant = {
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
  readonly cookie: string
}

type HttpResult = {
  readonly status: number
  readonly headers: Headers
  readonly text: string
}

type EndToEndService = {
  readonly relayUrl: string
  readonly apiUrl: string
  readonly webhook: WebhookController
  readonly provisionTenant: (options?: {
    readonly organizationSlug?: string
    readonly projectId?: string
    readonly projectSlug?: string
    readonly projectRoot?: string
  }) => Effect.Effect<Tenant>
  readonly relayFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>
  readonly apiFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>
  readonly apiJson: <S extends Schema.Top>(
    schema: S,
    path: string,
    init?: RequestInit,
  ) => Effect.Effect<S["Type"], never, S["DecodingServices"]>
}

export class EndToEndEnv extends Context.Service<EndToEndEnv, EndToEndService>()(
  "watchpost/tests/EndToEndEnv",
) {}

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const tcpUrlOf = (address: NetAddress.SocketAddress): string => {
  if (address._tag !== "InetAddressV4" && address._tag !== "InetAddressV6") {
    throw new Error(`预期 TCP 地址，实际收到：${address._tag}`)
  }
  return `http://127.0.0.1:${address.port}`
}

const readIncomingBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk)
    })
    request.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"))
    })
    request.on("error", reject)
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
      }>((resolve, reject) => {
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
        server.on("error", reject)
        server.listen(0, "127.0.0.1", () => {
          const address = server.address()
          if (address === null || typeof address === "string") {
            reject(new Error("无法获取本地 webhook 测试端口"))
            return
          }
          const url = `http://127.0.0.1:${address.port}/webhook`
          resolve({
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

const performFetch = (
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Effect.Effect<HttpResult> =>
  Effect.promise(async () => {
    const response = await fetch(`${baseUrl}${path}`, init)
    const text = await response.text()
    return { status: response.status, headers: response.headers, text }
  })

const extractCookie = (headers: Headers): string => {
  const raw = headers.get("set-cookie")
  if (raw === null) throw new Error("登录响应未返回 set-cookie")
  return raw
    .split(/,(?=[^;]+?=)/u)
    .map((part) => part.split(";")[0] ?? "")
    .filter((pair) => pair.includes("="))
    .join("; ")
}

const cryptoLayer = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

const sharedDomainLayer = Layer.provideMerge(
  Layer.mergeAll(
    eventStorePostgres,
    issueStorePostgres(eventTable),
    actionsPostgres,
    alertsPostgres,
    alertOutbox,
    inboxPostgres,
    outcomesPostgres,
    releasesPostgres,
    projectsPostgres,
    artifactsPostgres({ retentionDays: ARTIFACTS_RETENTION_DAYS }),
    tokenStore,
    userTokenStore,
    membershipStore,
    organizationStore,
    passwordResetNotifier(() => Effect.void),
  ),
  cryptoLayer,
)

const buildServersLayer = Layer.effect(
  EndToEndEnv,
  Effect.gen(function* () {
    const baseContext = yield* Effect.context<
      TestPostgresServices | Layer.Success<typeof sharedDomainLayer>
    >()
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
      consoleUrl: apiUrl,
      trustedOrigins: [apiUrl],
    })
    const apiServeLayer = HttpRouter.serve(
      Layer.mergeAll(apiAppRoutes, authRoutes, artifactRoutes),
      {
        middleware: (app) =>
          app.pipe(HttpMiddleware.cors({ allowedOrigins: [apiUrl], credentials: true })),
      },
    ).pipe(
      Layer.provide(apiReporting),
      Layer.provide(pageSize(DEFAULT_PAGE_SIZE)),
      Layer.provide(authProviders([])),
      Layer.provide(eventRetention(EVENT_RETENTION_DAYS)),
      Layer.provide(authorization),
      Layer.provide(apiIdentityLayer),
      Layer.provide(projectKeysStore({ ingestUrl: relayUrl })),
      Layer.provide(Layer.succeed(HttpServer.HttpServer, apiServer)),
      Layer.provide(NodeHttpServer.layerHttpServices),
      Layer.provide(Layer.succeedContext(baseContext)),
    )
    yield* Layer.build(apiServeLayer)

    const relayFetch = (path: string, init?: RequestInit) => performFetch(relayUrl, path, init)
    const apiFetch = (path: string, init?: RequestInit) => performFetch(apiUrl, path, init)

    const apiJson = <S extends Schema.Top>(
      schema: S,
      path: string,
      init?: RequestInit,
    ): Effect.Effect<S["Type"], never, S["DecodingServices"]> =>
      Effect.gen(function* () {
        const result = yield* apiFetch(path, init)
        if (result.status < 200 || result.status >= 300) {
          return yield* Effect.die(
            new Error(`API 请求失败 ${path}：HTTP ${result.status} ${result.text}`),
          )
        }
        return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(result.text).pipe(
          Effect.orDie,
        )
      })

    const provisionTenant = Effect.fnUntraced(function* (options?: {
      readonly organizationSlug?: string
      readonly projectId?: string
      readonly projectSlug?: string
      readonly projectRoot?: string
    }) {
      const organizationSlug = yield* Schema.decodeEffect(ProjectSlugSchema)(
        options?.organizationSlug ?? "acme",
      ).pipe(Effect.orDie)
      const teamSlug = yield* Schema.decodeEffect(ProjectSlugSchema)("core").pipe(Effect.orDie)
      const projectSlug = yield* Schema.decodeEffect(ProjectSlugSchema)(
        options?.projectSlug ?? "web",
      ).pipe(Effect.orDie)
      const projectId = yield* Schema.decodeEffect(ProjectIdSchema)(
        options?.projectId ?? "101",
      ).pipe(Effect.orDie)
      const email = `owner@${organizationSlug}.test`
      const password = "WatchpostTestPassword!123"

      const provisionedIdentity = yield* provisionIdentity({
        email,
        organization: organizationSlug,
        team: teamSlug,
        password: Option.some(password),
        secret: AUTH_SECRET,
        baseUrl: apiUrl,
        trustedOrigins: [apiUrl],
      }).pipe(Effect.provideContext(baseContext), Effect.orDie)

      const organizationId = yield* Schema.decodeEffect(OrganizationIdSchema)(
        provisionedIdentity.organizationId,
      ).pipe(Effect.orDie)
      const teamId = yield* Schema.decodeEffect(TeamIdSchema)(provisionedIdentity.teamId).pipe(
        Effect.orDie,
      )

      const provisionedProject = yield* provisionProject({
        projectId,
        organizationId,
        slug: projectSlug,
        teamIds: [teamId],
        projectRoot: Option.fromUndefinedOr(options?.projectRoot),
      }).pipe(Effect.provideContext(baseContext), Effect.orDie)

      const provisionedToken = yield* provisionToken({
        name: "e2e-owner-token",
        email: Option.some(email),
        organization: Option.none(),
        scopes: [...AUTH_SCOPE_VALUES],
        projectIds: [projectId],
        expiresInDays: Option.none(),
      }).pipe(Effect.provideContext(baseContext), Effect.orDie)

      const signIn = yield* apiFetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: apiUrl,
        },
        body: stringifyJson({ email, password }),
      })
      if (signIn.status < 200 || signIn.status >= 300) {
        return yield* Effect.die(
          new Error(`测试账号登录失败：HTTP ${signIn.status} ${signIn.text}`),
        )
      }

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
        cookie: extractCookie(signIn.headers),
      } satisfies Tenant
    })

    return EndToEndEnv.of({
      relayUrl,
      apiUrl,
      webhook,
      provisionTenant,
      relayFetch,
      apiFetch,
      apiJson,
    })
  }),
).pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(sharedDomainLayer))

const perTestWorkersLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const env = yield* EndToEndEnv
    env.webhook.reset()
    const workerContext = yield* Effect.context<
      TestPostgresServices | Layer.Success<typeof sharedDomainLayer> | EventManager
    >()
    const ingestLayer = consumer({
      concurrency: 2,
      leaseSeconds: 30,
      maxAttempts: 3,
      pollMilliseconds: 30,
      retryBackoffCapSeconds: 10,
    }).pipe(Layer.provide(Layer.succeedContext(workerContext)))
    yield* Layer.build(ingestLayer)

    const alertLayer = alertConsumer({ pollMilliseconds: 50 }).pipe(
      Layer.provide(Layer.succeedContext(workerContext)),
    )
    yield* Effect.forkScoped(Layer.launch(alertLayer))

    const deliveryLayer = deliveryConsumer({
      pollMilliseconds: 50,
      maxAttempts: 3,
    }).pipe(
      Layer.provide(NodeHttpClient.layerFetch),
      Layer.provide(Layer.succeedContext(workerContext)),
    )
    yield* Effect.forkScoped(Layer.launch(deliveryLayer))
  }),
).pipe(Layer.provide(EventManager.layer))

const suiteLayer = Layer.provideMerge(buildServersLayer, testPostgresLayer).pipe(
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)
const perTestLayer = Layer.provideMerge(perTestWorkersLayer, cleanDatabaseLayer)

export const withEndToEnd = (
  name: string,
  body: (
    test: Vitest.MethodsNonLive<
      TestPostgresServices | Layer.Success<typeof sharedDomainLayer> | EndToEndEnv
    >,
  ) => void,
): void => {
  vitestLayer(suiteLayer, { excludeTestServices: true })(name, (outerIt) => {
    outerIt.layer(perTestLayer, { buildPerTest: true })(body)
  })
}

export const waitUntil = Effect.fnUntraced(function* <A, E, R>(
  label: string,
  probe: Effect.Effect<Option.Option<A>, E, R>,
  options?: { readonly timeoutMs?: number; readonly intervalMs?: number },
) {
  const timeoutMs = options?.timeoutMs ?? 15_000
  const intervalMs = options?.intervalMs ?? 50
  const maxSteps = Math.max(1, Math.ceil(timeoutMs / intervalMs))
  for (let step = 0; step < maxSteps; step += 1) {
    const value = yield* probe
    if (Option.isSome(value)) return value.value
    yield* Effect.sleep(Duration.millis(intervalMs))
  }
  return yield* Effect.die(new Error(`等待「${label}」超时（${timeoutMs}ms）`))
})
