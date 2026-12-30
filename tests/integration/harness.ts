import { assert, layer as vitestLayer, type Vitest } from "@effect/vitest"
import { api, type EventId, type Issue, type IssueId } from "@watchpost/contract"
import { decodeJson, waitUntil, type SyncSchema } from "@watchpost/testing/effect"
import { extractCookie, fetchHttp, type HttpResult } from "@watchpost/testing/http"
import {
  cleanDatabaseLayer,
  queryRows,
  testPostgresLayer,
  type TestPostgresServices,
} from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Context, Effect, Layer, Option, References, Schema, type Scope } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { HttpApiClient } from "effect/http-api"

import { sendEnvelope } from "../shared/envelope.ts"
import {
  acquireAppStack,
  provisionBaseTenant,
  startWorkersInScope,
  type BaseTenant,
  type ProvisionTenantOptions,
  type WebhookController,
} from "../shared/stack.ts"

const ActiveCountSchema = Schema.Struct({ count: Schema.Int })

export type Tenant = BaseTenant
export type ApiClient = HttpApiClient.ForApi<typeof api>

const makeTenantClient = (
  relayUrl: string,
  apiFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>,
  tenantApi: ApiClient,
  tenant: Tenant,
) => {
  const auth = { authorization: `Bearer ${tenant.token}` }
  const json = { ...auth, "content-type": "application/json" }
  const apiJson = <S extends SyncSchema>(schema: S, path: string, init?: RequestInit) =>
    Effect.flatMap(apiFetch(path, init), (response) =>
      response.status >= 200 && response.status < 300
        ? decodeJson(schema, response.text)
        : Effect.die(new Error(`API 请求失败 ${path}：HTTP ${response.status} ${response.text}`)),
    )

  const tenantFetch = (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    if (!headers.has("authorization")) headers.set("authorization", auth.authorization)
    return apiFetch(path, { ...init, headers })
  }

  const sendJson = (method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown) =>
    tenantFetch(
      path,
      body === undefined
        ? { method }
        : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    )

  const getJson = <S extends SyncSchema>(schema: S, path: string) =>
    apiJson(schema, path, { headers: auth })

  const jsonMethod =
    (method: "POST" | "PUT") =>
    <S extends SyncSchema>(schema: S, path: string, body?: unknown) =>
      apiJson(
        schema,
        path,
        body === undefined
          ? { method, headers: auth }
          : { method, headers: json, body: JSON.stringify(body) },
      )

  const postEnvelope = (body: BodyInit, extraHeaders?: Readonly<Record<string, string>>) =>
    Effect.promise(() =>
      sendEnvelope(relayUrl, tenant.projectId, tenant.publicKey, body, extraHeaders),
    )

  const sendCronPing = (slug: string, payload: unknown) =>
    Effect.promise(() =>
      fetchHttp(`${relayUrl}/api/${tenant.projectId}/crons/${encodeURIComponent(slug)}/checkin`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
        },
        body: JSON.stringify(payload),
      }),
    )

  const waitForEvent = (eventId: EventId, label = `事件 ${eventId} 落库可读`) =>
    waitUntil(
      label,
      tenantApi.events.getEvent({ params: { projectId: tenant.projectId, eventId } }).pipe(
        Effect.asSome,
        Effect.catchTag("NotFoundError", () => Effect.succeedNone),
        Effect.orDie,
      ),
    )

  const waitForRawEvent = (eventId: EventId, label = `原始事件 ${eventId} 落库可读`) =>
    waitUntil(
      label,
      tenantApi.events.getRawEvent({ params: { projectId: tenant.projectId, eventId } }).pipe(
        Effect.asSome,
        Effect.catchTag("NotFoundError", () => Effect.succeedNone),
        Effect.orDie,
      ),
    )

  const waitForIssue = (label: string, match: (issues: readonly Issue[]) => Issue | undefined) =>
    waitUntil(
      label,
      tenantApi.issues.listIssues({ params: { projectId: tenant.projectId }, query: {} }).pipe(
        Effect.map((listed) => Option.fromUndefinedOr(match(listed.issues))),
        Effect.orDie,
      ),
      {
        diagnose: tenantApi.issues
          .listIssues({ params: { projectId: tenant.projectId }, query: {} })
          .pipe(
            Effect.map(
              (listed) =>
                `当前 issues(${String(listed.issues.length)}): ${listed.issues
                  .map((i) => `${i.id}[count=${String(i.count)},status=${i.status}]`)
                  .join(", ")}`,
            ),
            Effect.orDie,
          ),
      },
    )

  const waitForIssueCount = (issueId: IssueId, count: number, label: string) =>
    waitUntil(
      label,
      tenantApi.issues
        .getIssue({ params: { projectId: tenant.projectId, issueId }, query: {} })
        .pipe(
          Effect.map((issue) => (issue.count === count ? Option.some(issue) : Option.none())),
          Effect.orDie,
        ),
      {
        diagnose: tenantApi.issues
          .getIssue({ params: { projectId: tenant.projectId, issueId }, query: {} })
          .pipe(
            Effect.map(
              (issue) =>
                `当前 count=${String(issue.count)}, status=${issue.status}（期望 ${String(count)}）`,
            ),
            Effect.orDie,
          ),
      },
    )

  return {
    api: tenantApi,
    fetch: tenantFetch,
    sendJson,
    getJson,
    postJson: jsonMethod("POST"),
    putJson: jsonMethod("PUT"),
    sendEnvelope: postEnvelope,
    sendCronPing,
    sendEventOk: (body: BodyInit, extraHeaders?: Readonly<Record<string, string>>) =>
      Effect.tap(postEnvelope(body, extraHeaders), (response) =>
        Effect.sync(() => {
          assert.strictEqual(response.status, 200, response.text)
        }),
      ),
    waitForEvent,
    waitForRawEvent,
    waitForIssue,
    waitForIssueCount,
  }
}

export type TenantClient = ReturnType<typeof makeTenantClient>

const readActiveInboxCount = queryRows(
  sql`SELECT (
    (SELECT count(*) FROM ingest_error_inbox WHERE state IN ('pending', 'processing')) +
    (SELECT count(*) FROM ingest_transaction_inbox WHERE state IN ('pending', 'processing')) +
    (SELECT count(*) FROM ingest_item_inbox WHERE state IN ('pending', 'processing'))
  )::int AS count`,
  ActiveCountSchema,
)

export const waitForInboxDrained = (label = "ingest 队列消费完成") =>
  waitUntil(
    label,
    Effect.map(readActiveInboxCount, ([row]) =>
      row?.count === 0 ? Option.some(undefined) : Option.none(),
    ),
    {
      diagnose: Effect.map(
        readActiveInboxCount,
        ([row]) => `剩余未完成队列行：${String(row?.count ?? -1)}`,
      ),
    },
  )

export class EndToEndEnv extends Context.Service<
  EndToEndEnv,
  {
    readonly webhook: WebhookController
    readonly provisionTenant: (options?: ProvisionTenantOptions) => Effect.Effect<Tenant>
    readonly newTenant: (options?: ProvisionTenantOptions) => Effect.Effect<{
      readonly tenant: Tenant
      readonly client: TenantClient
    }>
    readonly signIn: (tenant: Pick<Tenant, "email" | "password">) => Effect.Effect<string>
    readonly apiFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>
    readonly forTenant: (tenant: Tenant) => Effect.Effect<TenantClient>
    readonly apiForCookie: (cookie: string) => Effect.Effect<ApiClient>
    readonly startWorkers: Effect.Effect<void, never, Scope.Scope>
  }
>()("watchpost/tests/EndToEndEnv") {}

const buildServersLayer = Layer.effect(
  EndToEndEnv,
  Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient
    const stack = yield* acquireAppStack()
    const apiFetch = (path: string, init?: RequestInit) =>
      Effect.promise(() => fetchHttp(`${stack.apiUrl}${path}`, init))

    const provisionTenant = (options?: ProvisionTenantOptions) =>
      provisionBaseTenant(stack, options)

    const signIn = Effect.fnUntraced(function* (tenant: Pick<Tenant, "email" | "password">) {
      const response = yield* apiFetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: stack.apiUrl },
        body: JSON.stringify({ email: tenant.email, password: tenant.password }),
      })
      if (response.status < 200 || response.status >= 300) {
        return yield* Effect.die(
          new Error(`测试账号登录失败：HTTP ${response.status} ${response.text}`),
        )
      }
      return extractCookie(response.headers)
    })

    const apiForCookie = (cookie: string) =>
      HttpApiClient.makeWith(api, {
        baseUrl: stack.apiUrl,
        httpClient: HttpClient.mapRequest(
          httpClient,
          HttpClientRequest.setHeader("cookie", cookie),
        ),
      })

    const forTenant = Effect.fnUntraced(function* (tenant: Tenant) {
      const tenantApi = yield* HttpApiClient.makeWith(api, {
        baseUrl: stack.apiUrl,
        httpClient: HttpClient.mapRequest(httpClient, HttpClientRequest.bearerToken(tenant.token)),
      })
      return makeTenantClient(stack.relayUrl, apiFetch, tenantApi, tenant)
    })

    const newTenant = (options?: ProvisionTenantOptions) =>
      Effect.flatMap(provisionTenant(options), (tenant) =>
        Effect.map(forTenant(tenant), (client) => ({ tenant, client })),
      )

    return EndToEndEnv.of({
      webhook: stack.webhook,
      provisionTenant,
      newTenant,
      signIn,
      apiFetch,
      forTenant,
      apiForCookie,
      startWorkers: Effect.flatMap(Effect.scope, (scope) =>
        startWorkersInScope(stack.context, scope),
      ),
    })
  }),
).pipe(Layer.provide(FetchHttpClient.layer))

const perTestWorkersLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const env = yield* EndToEndEnv
    env.webhook.reset()
    yield* env.startWorkers
  }),
)

const suiteLayer = Layer.provideMerge(buildServersLayer, testPostgresLayer).pipe(
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)
const perTestLayer = Layer.provideMerge(perTestWorkersLayer, cleanDatabaseLayer)

export const withEndToEnd = (
  name: string,
  body: (test: Vitest.MethodsNonLive<TestPostgresServices | EndToEndEnv>) => void,
): void => {
  vitestLayer(suiteLayer, { excludeTestServices: true })(name, (outerIt) => {
    outerIt.layer(perTestLayer, { buildPerTest: true })(body)
  })
}
