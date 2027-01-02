import { api } from "@watchpost/contract"
import { PasswordResetNotifier } from "@watchpost/identity/db"
import {
  serveLoopback,
  TestAuth,
  withAuth,
  expectStatus,
  type AuthHeaders,
  type HttpMethod,
  type HttpResult,
} from "@watchpost/testing/http"
import type { TestPostgresServices } from "@watchpost/testing/postgres"
import { Effect, Layer, References, Redacted, type Context } from "effect"
import { FetchHttpClient, HttpClient } from "effect/http"
import { HttpApiClient } from "effect/http-api"

import { apiServerLayer, apiStoresLayer } from "../src/layer.ts"

export type ApiClient = HttpApiClient.ForApi<typeof api>

export type MatrixCase<Fixture> = {
  readonly expected: number
  readonly method: HttpMethod
  readonly path: (fixture: Fixture) => string
  readonly body?: (fixture: Fixture) => unknown
  readonly reason: string
}

export const expectMatrixStatus = <Fixture>(
  check: MatrixCase<Fixture>,
  fixture: Fixture,
  auth: AuthHeaders,
): Effect.Effect<HttpResult, never, TestAuth> =>
  expectStatus(check.expected, {
    method: check.method,
    path: check.path(fixture),
    ...auth,
    body: check.body?.(fixture),
  })

const AUTH_SECRET = Redacted.make("watchpost-authz-integration-test-secret-0123456789")

const apiStoresTestLayer = Layer.merge(
  apiStoresLayer({ ingestUrl: "http://127.0.0.1:1", artifactsRetentionDays: 30 }),
  PasswordResetNotifier.layer(() => Effect.void),
)

export type ApiStoresServices = Layer.Success<typeof apiStoresTestLayer> | TestPostgresServices

export type ApiStoresContext = Context.Context<ApiStoresServices>

export const serveApi = (stores: ApiStoresContext) =>
  serveLoopback((baseUrl) =>
    apiServerLayer({
      authSecret: AUTH_SECRET,
      authBaseUrl: baseUrl,
      authConsoleUrl: baseUrl,
      authTrustedOrigins: [baseUrl],
      pageSize: 25,
      eventRetentionDays: 30,
      disableListenLog: true,
      disableLogger: true,
    }).pipe(Layer.provide(Layer.succeedContext(stores))),
  )

const bootApi = Layer.unwrap(
  Effect.gen(function* () {
    const baseUrl = yield* serveApi(yield* Effect.context<ApiStoresServices>())
    return Layer.succeed(TestAuth, { secret: AUTH_SECRET, baseUrl, trustedOrigins: [baseUrl] })
  }),
)

export const apiTestLayer = Layer.provideMerge(bootApi, apiStoresTestLayer).pipe(
  Layer.provideMerge(FetchHttpClient.layer),
  Layer.provideMerge(Layer.succeed(References.MinimumLogLevel, "Error")),
)

export const apiClient = (
  auth: AuthHeaders,
): Effect.Effect<ApiClient, never, TestAuth | HttpClient.HttpClient> =>
  Effect.flatMap(TestAuth, ({ baseUrl }) =>
    Effect.flatMap(HttpClient.HttpClient, (httpClient) =>
      HttpApiClient.makeWith(api, { baseUrl, httpClient: withAuth(auth)(httpClient) }),
    ),
  )
