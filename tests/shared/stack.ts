import { AUTH_SCOPE_VALUES } from "@watchpost/identity"
import { PasswordResetNotifier, provisionIdentity, provisionToken } from "@watchpost/identity/db"
import { IngestQueue, IngestItemQueue } from "@watchpost/inbox/db"
import { ActionLog } from "@watchpost/issues/db"
import { ConfigPatch, dsnOf } from "@watchpost/projects"
import { configureProject, provisionProject } from "@watchpost/projects/db"
import { acquireLoopbackHttpServer, acquireLoopbackServer, TestAuth } from "@watchpost/testing/http"
import {
  organizationId as decodeOrganizationId,
  projectId as decodeProjectId,
  slug,
  teamId as decodeTeamId,
} from "@watchpost/testing/ids"
import type { TestPostgresServices } from "@watchpost/testing/postgres"
import { apiServerLayer, apiStoresLayer } from "api/layer"
import { Context, Effect, Layer, Option, Redacted, type Scope } from "effect"
import { relayServerLayer } from "relay/layer"
import { workerConsumersLayer } from "worker/layer"

const AUTH_SECRET = Redacted.make("watchpost-cross-app-test-secret-0123456789abcdef")
const TEST_PASSWORD = "WatchpostTestPassword!123"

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
    IngestQueue.layer,
    IngestItemQueue.layer,
    ActionLog.layer,
    PasswordResetNotifier.layer(() => Effect.void),
  )

export type AppStackContext =
  | TestPostgresServices
  | Layer.Success<ReturnType<typeof stackStoresLayer>>
  | TestAuth

const trustedOriginsOf = (apiUrl: string, consoleUrl: string | undefined): readonly string[] =>
  consoleUrl === undefined ? [apiUrl] : [apiUrl, consoleUrl]

export const acquireAppStack = Effect.fnUntraced(function* (options?: {
  readonly consoleUrl?: string
}) {
  const postgresContext = yield* Effect.context<TestPostgresServices>()
  const relay = yield* acquireLoopbackHttpServer
  const webhook = yield* acquireWebhookController
  const stores = yield* Layer.build(
    stackStoresLayer(relay.baseUrl).pipe(Layer.provideMerge(Layer.succeedContext(postgresContext))),
  )
  const shared = Layer.succeedContext(stores)
  yield* relay.serve(
    relayServerLayer({ maxBodyBytes: BigInt(1024 * 1024) }).pipe(Layer.provide(shared)),
  )

  const api = yield* acquireLoopbackHttpServer
  const trustedOrigins = trustedOriginsOf(api.baseUrl, options?.consoleUrl)
  yield* api.serve(
    apiServerLayer({
      authSecret: AUTH_SECRET,
      authBaseUrl: api.baseUrl,
      authConsoleUrl: options?.consoleUrl ?? api.baseUrl,
      authTrustedOrigins: trustedOrigins,
      pageSize: 25,
      eventRetentionDays: 30,
      allowPrivateWebhookTargets: true,
    }).pipe(Layer.provide(shared)),
  )
  const auth = TestAuth.of({ secret: AUTH_SECRET, baseUrl: api.baseUrl, trustedOrigins })

  return {
    relayUrl: relay.baseUrl,
    apiUrl: api.baseUrl,
    webhook,
    auth,
    trustedOrigins,
    context: Context.add(stores, TestAuth, auth),
  }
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
    const organizationSlug = slug(options?.organizationSlug ?? "acme")
    const projectSlug = slug(options?.projectSlug ?? "web")
    const projectId = decodeProjectId(options?.projectId ?? "101")
    const email = `owner@${organizationSlug}.test`

    const identity = yield* provisionIdentity({
      email,
      organization: organizationSlug,
      team: slug("core"),
      password: Option.some(TEST_PASSWORD),
      secret: AUTH_SECRET,
      baseUrl: stack.apiUrl,
      trustedOrigins: stack.trustedOrigins,
    }).pipe(Effect.orDie)
    const organizationId = decodeOrganizationId(identity.organizationId)
    const teamId = decodeTeamId(identity.teamId)
    const project = yield* provisionProject({
      projectId,
      organizationId,
      slug: projectSlug,
      teamIds: [teamId],
      platform: Option.none(),
      projectRoot: Option.fromUndefinedOr(options?.projectRoot),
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
    }).pipe(Effect.orDie)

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
