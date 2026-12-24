import { assert, layer as vitestLayer, type Vitest } from "@effect/vitest"
import { StoredEventSchema } from "@watchpost/eventstore"
import { IssueSchema, type Issue } from "@watchpost/issues"
import { decodeJson, listSchema, waitUntil, type SyncSchema } from "@watchpost/testing/effect"
import { extractCookie, fetchHttp, type HttpResult } from "@watchpost/testing/http"
import {
  cleanDatabaseLayer,
  queryRows,
  testPostgresLayer,
  type TestPostgresServices,
} from "@watchpost/testing/postgres"
import { sql } from "drizzle-orm"
import { Context, Effect, Layer, Option, References, Schema, type Scope } from "effect"

import { sendEnvelope } from "../shared/envelope.ts"
import {
  acquireAppStack,
  provisionBaseTenant,
  startWorkersInScope,
  type BaseTenant,
  type ProvisionTenantOptions,
  type WebhookController,
} from "../shared/stack.ts"

const IssueListSchema = listSchema("issues", IssueSchema)
const ActiveCountSchema = Schema.Struct({ count: Schema.Int })

export type Tenant = BaseTenant

const makeTenantClient = (
  relayUrl: string,
  apiFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>,
  tenant: Tenant,
) => {
  const auth = { authorization: `Bearer ${tenant.token}` }
  const json = { ...auth, "content-type": "application/json" }
  const resolve = (path: string) =>
    path.startsWith("/api/") ? path : `/api/${tenant.projectId}${path}`

  const apiJson = <S extends SyncSchema>(schema: S, path: string, init?: RequestInit) =>
    Effect.flatMap(apiFetch(resolve(path), init), (response) =>
      response.status >= 200 && response.status < 300
        ? decodeJson(schema, response.text)
        : Effect.die(
            new Error(`API 请求失败 ${resolve(path)}：HTTP ${response.status} ${response.text}`),
          ),
    )

  const tenantFetch = (path: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    if (!headers.has("authorization")) headers.set("authorization", auth.authorization)
    return apiFetch(resolve(path), { ...init, headers })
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

  const getJsonWithCookie = <S extends SyncSchema>(schema: S, path: string, cookie: string) =>
    apiJson(schema, path, { headers: { cookie } })

  const jsonMethod =
    (method: "POST" | "PATCH" | "PUT") =>
    <S extends SyncSchema>(schema: S, path: string, body?: unknown) =>
      apiJson(
        schema,
        path,
        body === undefined
          ? { method, headers: auth }
          : { method, headers: json, body: JSON.stringify(body) },
      )

  const poll = <S extends SyncSchema>(schema: S, path: string, label: string) =>
    waitUntil(
      label,
      Effect.flatMap(tenantFetch(path), (response) => {
        if (response.status === 404) return Effect.succeedNone
        if (response.status !== 200) {
          return Effect.die(
            new Error(`轮询 ${resolve(path)} 失败：HTTP ${response.status} ${response.text}`),
          )
        }
        return Effect.asSome(decodeJson(schema, response.text))
      }),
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

  return {
    fetch: tenantFetch,
    sendJson,
    getJson,
    getJsonWithCookie,
    postJson: jsonMethod("POST"),
    patchJson: jsonMethod("PATCH"),
    putJson: jsonMethod("PUT"),
    sendEnvelope: postEnvelope,
    sendCronPing,
    sendEventOk: (body: BodyInit, extraHeaders?: Readonly<Record<string, string>>) =>
      Effect.tap(postEnvelope(body, extraHeaders), (response) =>
        Effect.sync(() => {
          assert.strictEqual(response.status, 200, response.text)
        }),
      ),
    waitForEvent: (eventId: string, label = `事件 ${eventId} 落库可读`) =>
      poll(StoredEventSchema, `/events/${eventId}`, label),
    waitForRawEvent: <S extends SyncSchema>(
      schema: S,
      eventId: string,
      label = `原始事件 ${eventId} 落库可读`,
    ) => poll(schema, `/events/${eventId}/json`, label),
    waitForIssue: (
      label: string,
      match: (issues: readonly Issue[]) => Issue | undefined = (issues) => issues[0],
    ) =>
      waitUntil(
        label,
        Effect.map(getJson(IssueListSchema, "/issues"), (listed) =>
          Option.fromUndefinedOr(match(listed.issues)),
        ),
      ),
    waitForIssueCount: (issueId: string, count: number, label: string) =>
      waitUntil(
        label,
        Effect.map(getJson(IssueSchema, `/issues/${issueId}`), (issue) =>
          issue.count === count ? Option.some(issue) : Option.none(),
        ),
      ),
  }
}

export type TenantClient = ReturnType<typeof makeTenantClient>

export const waitForInboxDrained = (label = "ingest 队列消费完成") =>
  waitUntil(
    label,
    Effect.map(
      queryRows(
        sql`SELECT (
          (SELECT count(*) FROM ingest_error_inbox WHERE state IN ('pending', 'processing')) +
          (SELECT count(*) FROM ingest_transaction_inbox WHERE state IN ('pending', 'processing')) +
          (SELECT count(*) FROM ingest_item_inbox WHERE state IN ('pending', 'processing'))
        )::int AS count`,
        ActiveCountSchema,
      ),
      ([row]) => (row?.count === 0 ? Option.some(undefined) : Option.none()),
    ),
  )

export class EndToEndEnv extends Context.Service<
  EndToEndEnv,
  {
    readonly webhook: WebhookController
    readonly provisionTenant: (options?: ProvisionTenantOptions) => Effect.Effect<Tenant>
    readonly signIn: (tenant: Pick<Tenant, "email" | "password">) => Effect.Effect<string>
    readonly apiFetch: (path: string, init?: RequestInit) => Effect.Effect<HttpResult>
    readonly forTenant: (tenant: Tenant) => TenantClient
    readonly startWorkers: Effect.Effect<void, never, Scope.Scope>
  }
>()("watchpost/tests/EndToEndEnv") {}

const buildServersLayer = Layer.effect(
  EndToEndEnv,
  Effect.gen(function* () {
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

    return EndToEndEnv.of({
      webhook: stack.webhook,
      provisionTenant,
      signIn,
      apiFetch,
      forTenant: (tenant) => makeTenantClient(stack.relayUrl, apiFetch, tenant),
      startWorkers: Effect.flatMap(Effect.scope, (scope) =>
        startWorkersInScope(stack.context, scope),
      ),
    })
  }),
)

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
