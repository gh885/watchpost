import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"

import * as Sentry from "@sentry/node"
import { parseEnvelope, type Envelope } from "@watchpost/envelope"
import { Result } from "effect"

const HOST = "127.0.0.1"
const parsePort = (raw: string | undefined): number => {
  if (raw === undefined) return 4567
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`CAPTURE_PORT 必须是 1-65535 的整数，收到：${raw}`)
  }
  return port
}
const PORT = parsePort(process.env.CAPTURE_PORT)
const SAMPLE_PATH = fileURLToPath(new URL("../docs/samples/envelope-raw.txt", import.meta.url))

type Captured = {
  method: string
  url: string
  headers: Record<string, string | string[] | undefined>
  body: string
  envelope: Envelope
  compressed: boolean
  compressedBytes: number
}

const describeItems = (envelope: Envelope): string[] =>
  envelope.items.map(({ header }) =>
    header.length === undefined ? header.type : `${header.type}(${header.length}B)`,
  )

let resolveCapture: (captured: Captured) => void = () => {}
const capture = new Promise<Captured>((resolve) => {
  resolveCapture = resolve
})

const handleCapture = async (request: IncomingMessage, response: ServerResponse) => {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks)
  const compressed = request.headers["content-encoding"] === "gzip"
  const bytes = compressed ? gunzipSync(raw) : raw
  const parsed = parseEnvelope(bytes)
  if (Result.isFailure(parsed)) {
    response.writeHead(400, { "content-type": "application/json" })
    response.end(JSON.stringify({ detail: parsed.failure.code }))
    return
  }
  const envelope = parsed.success
  const body = bytes.toString("utf8")

  response.writeHead(200, { "content-type": "application/json" })
  response.end(JSON.stringify({ id: envelope.header.event_id ?? randomUUID() }))

  resolveCapture({
    method: request.method ?? "POST",
    url: request.url ?? "/",
    headers: request.headers,
    body,
    envelope,
    compressed,
    compressedBytes: raw.byteLength,
  })
}

const server = createServer((request, response) => {
  void handleCapture(request, response)
})

await new Promise<void>((resolve) => {
  server.listen(PORT, HOST, () => {
    resolve()
  })
})

Sentry.init({
  dsn: `http://publickey@${HOST}:${PORT}/1`,
  environment: "capture",
  serverName: "watchpost-capture",
  tracesSampleRate: 0,
  integrations: (defaults) => defaults.filter((integration) => integration.name !== "Context"),
})
Sentry.setUser({ id: "4f2a1d", username: "demo" })
Sentry.setTag("capture.source", "capture-envelope.ts")
Sentry.addBreadcrumb({
  category: "capture",
  level: "info",
  message: "生成协议采集样本",
})
Sentry.captureException(
  new Error("Watchpost 协议采集样本", { cause: new Error("底层原因：连接数据库失败") }),
)

const flushed = await Sentry.flush(5000)
if (!flushed) {
  console.error("SDK 未在超时时间内完成上报")
}

const captured = await Promise.race([
  capture,
  new Promise<null>((resolve) => {
    setTimeout(() => {
      resolve(null)
    }, 5000)
  }),
])

server.close()

if (!captured) {
  throw new Error("未在超时时间内收到 Envelope 请求")
}

const headerLines = Object.entries(captured.headers)
  .filter(([, value]) => value !== undefined)
  .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : value}`)

const sample = [`${captured.method} ${captured.url}`, ...headerLines, "", captured.body].join("\n")

await mkdir(dirname(SAMPLE_PATH), { recursive: true })
await writeFile(SAMPLE_PATH, sample.endsWith("\n") ? sample : `${sample}\n`, "utf8")

console.log(
  [
    `已写入 ${SAMPLE_PATH}`,
    `压缩: ${captured.compressed ? `gzip (${captured.compressedBytes} 字节)` : "无"}`,
    `解压后: ${captured.body.length} 字符`,
    `items: ${describeItems(captured.envelope).join(", ")}`,
  ].join("\n"),
)
