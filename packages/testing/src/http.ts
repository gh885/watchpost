import { once } from "node:events"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { assert } from "@effect/vitest"
import { Context, Effect, Layer, Scope, type Redacted } from "effect"
import { HttpClient, HttpClientRequest, HttpServer, type HttpServerError } from "effect/http"

import { decodeJson, type SyncSchema } from "./effect.ts"

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

export type AuthHeaders = {
  readonly cookie?: string
  readonly bearer?: string
}

export type RequestOptions = AuthHeaders & {
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: unknown
}

export type TestRequest = RequestOptions & {
  readonly method: HttpMethod
  readonly path: string
}

const methodRequest =
  (method: HttpMethod) =>
  (path: string, options: RequestOptions = {}): TestRequest => ({ method, path, ...options })

export const GET = methodRequest("GET")
export const POST = methodRequest("POST")
export const PATCH = methodRequest("PATCH")
export const DELETE = methodRequest("DELETE")

export class TestAuth extends Context.Service<
  TestAuth,
  {
    readonly secret: Redacted.Redacted
    readonly baseUrl: string
    readonly trustedOrigins: readonly string[]
  }
>()("watchpost/testing/TestAuth") {}

export type HttpResult = {
  readonly status: number
  readonly headers: Headers
  readonly text: string
}

export const fetchHttp = async (url: string, init?: RequestInit): Promise<HttpResult> => {
  const response = await fetch(url, init)
  return { status: response.status, headers: response.headers, text: await response.text() }
}

export const withAuth =
  (auth: AuthHeaders) =>
  (httpClient: HttpClient.HttpClient): HttpClient.HttpClient =>
    HttpClient.mapRequest(httpClient, (current) => {
      const withCookie =
        auth.cookie === undefined
          ? current
          : HttpClientRequest.setHeader(current, "cookie", auth.cookie)
      return auth.bearer === undefined
        ? withCookie
        : HttpClientRequest.bearerToken(withCookie, auth.bearer)
    })

export const send = (request: TestRequest): Effect.Effect<HttpResult, never, TestAuth> =>
  Effect.flatMap(TestAuth, ({ baseUrl }) =>
    Effect.promise(() => {
      const headers = new Headers(request.headers)
      if (request.cookie !== undefined) headers.set("cookie", request.cookie)
      if (request.bearer !== undefined) headers.set("authorization", `Bearer ${request.bearer}`)
      const body = request.body === undefined ? undefined : JSON.stringify(request.body)
      if (body !== undefined && !headers.has("content-type")) {
        headers.set("content-type", "application/json")
      }
      const init: RequestInit = { method: request.method, headers }
      return fetchHttp(`${baseUrl}${request.path}`, body === undefined ? init : { ...init, body })
    }),
  )

const authLabel = (request: TestRequest): string => {
  if (request.bearer !== undefined) return "bearer"
  if (request.cookie !== undefined) return "cookie"
  return "匿名"
}

export const expectStatus = (
  expected: number,
  request: TestRequest,
  message?: string,
): Effect.Effect<HttpResult, never, TestAuth> =>
  Effect.tap(send(request), (result) =>
    Effect.sync(() => {
      const label = `${request.method} ${request.path}（${authLabel(request)}）`
      assert.strictEqual(
        result.status,
        expected,
        message === undefined ? label : `${label}：${message}`,
      )
    }),
  )

export const sendJson = <S extends SyncSchema>(
  schema: S,
  request: TestRequest,
): Effect.Effect<{ readonly status: number; readonly body: S["Type"] }, never, TestAuth> =>
  Effect.flatMap(send(request), (result) =>
    Effect.map(decodeJson(schema, result.text), (body) => ({ status: result.status, body })),
  )

export const signInCookie = (
  email: string,
  password: string,
): Effect.Effect<string, never, TestAuth> =>
  Effect.flatMap(TestAuth, ({ baseUrl }) =>
    Effect.map(
      expectStatus(
        200,
        POST("/api/auth/sign-in/email", {
          headers: { origin: baseUrl },
          body: { email, password },
        }),
        `登录失败：${email}`,
      ),
      (result) => extractCookie(result.headers),
    ),
  )

export const tcpUrlOf = (address: { readonly _tag: string; readonly port?: number }): string => {
  if (
    (address._tag === "TcpAddress" ||
      address._tag === "InetAddressV4" ||
      address._tag === "InetAddressV6") &&
    address.port !== undefined
  ) {
    return `http://127.0.0.1:${address.port}`
  }
  throw new Error(`期望 TCP 地址，实际得到 ${address._tag}`)
}

export const extractCookie = (headers: Headers): string => {
  const pairs = headers
    .getSetCookie()
    .map((header) => header.split(";")[0]?.trim())
    .filter((pair): pair is string => pair !== undefined && pair !== "")
  if (pairs.length === 0) throw new Error("响应中缺少 Set-Cookie")
  return pairs.join("; ")
}

const LOOPBACK_SERVER_OPTIONS = {
  host: "127.0.0.1",
  port: 0,
  gracefulShutdownTimeout: "1 second",
} as const

export type ServedRequirements =
  | HttpServer.HttpServer
  | Layer.Success<typeof NodeHttpServer.layerHttpServices>

export type LoopbackHttpServer = {
  readonly baseUrl: string
  readonly serve: <E, R>(
    app: Layer.Layer<never, E, R>,
  ) => Effect.Effect<void, E | HttpServerError.ServeError, Exclude<R, ServedRequirements>>
}

export const acquireLoopbackHttpServer: Effect.Effect<
  LoopbackHttpServer,
  HttpServerError.ServeError,
  Scope.Scope
> = Effect.gen(function* () {
  const server = yield* NodeHttpServer.make(() => createServer(), LOOPBACK_SERVER_OPTIONS)
  const scope = yield* Effect.scope
  return {
    baseUrl: tcpUrlOf(server.address),
    serve: (app) =>
      Layer.build(
        app.pipe(
          Layer.provide([
            Layer.succeed(HttpServer.HttpServer, server),
            NodeHttpServer.layerHttpServices,
          ]),
        ),
      ).pipe(Effect.provideService(Scope.Scope, scope), Effect.asVoid),
  }
})

export const serveLoopback = <E, R>(
  makeApp: (baseUrl: string) => Layer.Layer<never, E, R>,
): Effect.Effect<
  string,
  E | HttpServerError.ServeError,
  Scope.Scope | Exclude<R, ServedRequirements>
> =>
  Effect.flatMap(acquireLoopbackHttpServer, (server) =>
    Effect.as(server.serve(makeApp(server.baseUrl)), server.baseUrl),
  )

export const acquireLoopbackServer = (
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Effect.Effect<string, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.promise(async () => {
      const server = createServer(handler)
      server.listen(0, "127.0.0.1")
      await once(server, "listening")
      const address = server.address()
      if (address === null || typeof address === "string") throw new Error("无法获取本地测试端口")
      return { server, url: `http://127.0.0.1:${address.port}` }
    }),
    ({ server }) =>
      Effect.promise(async () => {
        server.closeAllConnections()
        server.close()
        await once(server, "close")
      }).pipe(Effect.ignore),
  ).pipe(Effect.map(({ url }) => url))
