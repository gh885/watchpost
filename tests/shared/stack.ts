import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { AUTH_SCOPE_VALUES } from "@watchpost/identity"
import { provisionIdentity, provisionToken } from "@watchpost/identity/db"
import { passwordResetNotifier } from "@watchpost/identity/service"
import { ingestItemQueueLayer, ingestQueueLayer } from "@watchpost/inbox/db"
import { COMMIT_WINDOW_SECONDS } from "@watchpost/issues"
import { actionLogLayer } from "@watchpost/issues/db"
import {
  ConfigPatch,
  dsnOf,
  OrganizationIdSchema,
  ProjectIdSchema,
  SlugSchema,
  TeamIdSchema,
} from "@watchpost/projects"
import { configureProject, provisionProject } from "@watchpost/projects/db"
import { makeDecoder } from "@watchpost/testing/effect"
import { acquireLoopbackServer, tcpUrlOf } from "@watchpost/testing/http"
import type { TestPostgresServices } from "@watchpost/testing/postgres"
import { apiServerLayer, apiStoresLayer } from "api/layer"
import { type Context, Effect, Layer, Option, Redacted, type Scope } from "effect"
import { HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { relayServerLayer } from "relay/layer"
import { workerConsumersLayer } from "worker/layer"

const AUTH_SECRET = Redacted.make("watchpost-cross-app-test-secret-0123456789abcdef")
const TEST_PASSWORD = "WatchpostTestPassword!123"
const SERVER_OPTIONS = { host: "127.0.0.1", port: 0, gracefulShutdownTimeout: "1 second" } as const
const decodeSlug = makeDecoder(SlugSchema)
const decodeProjectId = makeDecoder(ProjectIdSchema)
const decodeOrgId = makeDecoder(OrganizationIdSchema)
const decodeTeamId = makeDecoder(TeamIdSchema)

export type WebhookRequest = {
  readonly method: string
  readonly path: string
  readonly headers: Readonly<Record<string, string | undefined>>
  readonly body: string
}

export type ProvisionTenantOptions = {
  readonly organizationSlug?: string
  readonly projectId?: string
  readonly projectSlug?: string
  readonly projectRoot?: string
  readonly eventQuotaPerHour?: number
}

const acquireWebhookController = Effect.gen(function* () {
  const requests: WebhookRequest[] = []
  const statuses: number[] = []
  const baseUrl = yield* acquireLoopbackServer((request, response) => {
    void (async () => {
      try {
        const chunks: Buffer[] = []
        for await (const chunk of request) {
          if (typeof chunk === "string" || chunk instanceof Uint8Array) {
            chunks.push(Buffer.from(chunk))
          }
        }
        const headers = Object.fromEntries(
          Object.entries(request.headers).map(([key, value]) => [
            key,
            Array.isArray(value) ? value.join(", ") : value,
          ]),
        )
        requests.push({
          method: request.method ?? "GET",
          path: request.url ?? "/",
          headers,
          body: Buffer.concat(chunks).toString("utf8"),
        })
        const status = statuses.shift() ?? 200
        response
          .writeHead(status, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: status >= 200 && status < 300 }))
      } catch {
        response.writeHead(500).end()
      }
    })()
  })
  return {
    url: `${baseUrl}/webhook`,
    received: (): readonly WebhookRequest[] => [...requests],
    enqueueStatuses: (next: readonly number[]) => {
      statuses.push(...next)
    },
    reset: () => {
      requests.length = 0
      statuses.length = 0
    },
  }
})

export type WebhookController = Effect.Success<typeof acquireWebhookController>

const stackStoresLayer = (ingestUrl: string) =>
  Layer.mergeAll(
    apiStoresLayer({ ingestUrl, artifactsRetentionDays: 30 }),
    ingestQueueLayer,
    ingestItemQueueLayer,
    actionLogLayer,
    passwordResetNotifier(() => Effect.void),
  )

export type AppStackContext =
  | TestPostgresServices
  | Layer.Success<ReturnType<typeof stackStoresLayer>>

const makeServer = () => NodeHttpServer.make(() => createServer(), SERVER_OPTIONS)

export const acquireAppStack = Effect.fnUntraced(function* (options?: {
  readonly consoleUrl?: string
}) {
  const postgresContext = yield* Effect.context<TestPostgresServices>()
  const relayServer = yield* makeServer()
  const apiServer = yield* makeServer()
  const webhook = yield* acquireWebhookController
  const relayUrl = tcpUrlOf(relayServer.address)
  const apiUrl = tcpUrlOf(apiServer.address)
  const trustedOrigins = options?.consoleUrl !== undefined ? [apiUrl, options.consoleUrl] : [apiUrl]

  const storesContext = yield* Layer.build(
    stackStoresLayer(relayUrl).pipe(Layer.provideMerge(Layer.succeedContext(postgresContext))),
  )
  const sharedLayer = Layer.succeedContext(storesContext)
  const mountServer = <R, E>(
    server: HttpServer.HttpServer["Service"],
    serverLayer: Layer.Layer<never, E, R>,
  ) =>
    Layer.build(
      serverLayer.pipe(
        Layer.provide([
          Layer.succeed(HttpServer.HttpServer, server),
          NodeHttpServer.layerHttpServices,
          sharedLayer,
        ]),
      ),
    )

  yield* mountServer(relayServer, relayServerLayer({ maxBodyBytes: BigInt(1024 * 1024) }))
  yield* mountServer(
    apiServer,
    apiServerLayer({
      authSecret: AUTH_SECRET,
      authBaseUrl: apiUrl,
      authConsoleUrl: options?.consoleUrl ?? apiUrl,
      authTrustedOrigins: trustedOrigins,
      pageSize: 25,
      eventRetentionDays: 30,
      allowPrivateWebhookTargets: true,
    }),
  )

  return { relayUrl, apiUrl, webhook, trustedOrigins, context: storesContext }
})

export type AppStack = Effect.Success<ReturnType<typeof acquireAppStack>>

export const startWorkersInScope = Effect.fnUntraced(function* (
  context: Context.Context<AppStackContext>,
  scope: Scope.Scope,
) {
  const consumers = workerConsumersLayer({
    concurrency: 2,
    leaseSeconds: 30,
    maxAttempts: 3,
    pollMilliseconds: 30,
    retryBackoffCapSeconds: 10,
    deliveryMaxAttempts: 3,
    allowPrivateWebhookTargets: true,
    smtp: Option.none(),
  }).pipe(Layer.provide(Layer.succeedContext(context)))
  yield* Effect.forkIn(Layer.launch(consumers), scope)
})

export const provisionBaseTenant = (
  stack: Pick<AppStack, "apiUrl" | "relayUrl" | "trustedOrigins" | "context">,
  options?: ProvisionTenantOptions,
) =>
  Effect.gen(function* () {
    const organizationSlug = decodeSlug(options?.organizationSlug ?? "acme")
    const projectSlug = decodeSlug(options?.projectSlug ?? "web")
    const projectId = decodeProjectId(options?.projectId ?? "101")
    const email = `owner@${organizationSlug}.test`

    const identity = yield* provisionIdentity({
      email,
      organization: organizationSlug,
      team: decodeSlug("core"),
      password: Option.some(TEST_PASSWORD),
      secret: AUTH_SECRET,
      baseUrl: stack.apiUrl,
      trustedOrigins: stack.trustedOrigins,
    })
    const organizationId = decodeOrgId(identity.organizationId)
    const teamId = decodeTeamId(identity.teamId)
    const projectRoot = Option.fromUndefinedOr(options?.projectRoot)
    const project = yield* provisionProject({
      projectId,
      organizationId,
      slug: projectSlug,
      teamIds: [teamId],
      platform: Option.none(),
      projectRoot,
    })

    if (options?.eventQuotaPerHour !== undefined) {
      yield* configureProject({
        projectId,
        projectRoot: ConfigPatch.keep(),
        eventQuotaPerHour: ConfigPatch.set(options.eventQuotaPerHour),
        transactionQuotaPerHour: ConfigPatch.keep(),
      })
    }

    const token = yield* provisionToken({
      name: "test-owner-token",
      email: Option.some(email),
      organization: Option.none(),
      scopes: [...AUTH_SCOPE_VALUES],
      projectIds: [projectId],
      expiresInDays: Option.none(),
    })

    return {
      email,
      password: TEST_PASSWORD,
      organizationId,
      organizationSlug,
      teamId,
      projectId,
      projectSlug,
      publicKey: project.publicKey,
      dsn: dsnOf(stack.relayUrl, { projectId, publicKey: project.publicKey }),
      token: Redacted.value(token.token),
    }
  }).pipe(Effect.provideContext(stack.context), Effect.orDie)

export type BaseTenant = Effect.Success<ReturnType<typeof provisionBaseTenant>>

export const backdateActionLogPastCommitWindow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  const shift = COMMIT_WINDOW_SECONDS + 1
  yield* sql`UPDATE alert_rules SET created_at = created_at - make_interval(secs => ${shift})`.pipe(
    Effect.orDie,
  )
  yield* sql`UPDATE issue_action_log SET occurred_at = occurred_at - make_interval(secs => ${shift})`.pipe(
    Effect.orDie,
  )
})
