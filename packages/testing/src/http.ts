import { once } from "node:events"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"

import { Effect, type Scope } from "effect"

export type HttpResult = {
  readonly status: number
  readonly headers: Headers
  readonly text: string
}

export const stringifyJson = (value: unknown): string => JSON.stringify(value)

export const fetchHttp = async (url: string, init?: RequestInit): Promise<HttpResult> => {
  const response = await fetch(url, init)
  return { status: response.status, headers: response.headers, text: await response.text() }
}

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
  const cookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : (headers.get("set-cookie")?.split(",") ?? [])
  const pairs = cookies
    .map((header) => header.split(";")[0]?.trim())
    .filter((pair): pair is string => pair !== undefined && pair !== "")
  if (pairs.length === 0) throw new Error("响应中缺少 Set-Cookie")
  return pairs.join("; ")
}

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
