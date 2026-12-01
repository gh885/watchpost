import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import * as Sentry from "@sentry/node";

type Captured = {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  compressed: boolean;
  compressedBytes: number;
};

const host = "127.0.0.1";
const port = Number(process.env.CAPTURE_PORT ?? 4567);
const samplePath = fileURLToPath(new URL("../docs/samples/envelope-raw.txt", import.meta.url));

let resolveCapture: (captured: Captured) => void = () => {};
const capture = new Promise<Captured>((resolve) => {
  resolveCapture = resolve;
});

const server = createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks);
  const compressed = request.headers["content-encoding"] === "gzip";
  const body = (compressed ? gunzipSync(raw) : raw).toString("utf8");
  const envelopeHeader = JSON.parse(body.split("\n")[0] ?? "{}") as { event_id?: string };

  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ id: envelopeHeader.event_id ?? randomUUID() }));

  resolveCapture({
    method: request.method ?? "POST",
    url: request.url ?? "/",
    headers: request.headers,
    body,
    compressed,
    compressedBytes: raw.byteLength,
  });
});

await new Promise<void>((resolve) => server.listen(port, host, resolve));

Sentry.init({
  dsn: `http://publickey@${host}:${port}/1`,
  environment: "capture",
  serverName: "watchpost-capture",
  tracesSampleRate: 0,
  integrations: (defaults) => defaults.filter((integration) => integration.name !== "Context"),
});
Sentry.setUser({ id: "4f2a1d", username: "demo" });
Sentry.setTag("capture.source", "capture-envelope.ts");
Sentry.addBreadcrumb({
  category: "capture",
  level: "info",
  message: "生成协议采集样本",
});
Sentry.captureException(
  new Error("Watchpost 协议采集样本", { cause: new Error("底层原因：连接数据库失败") }),
);

const flushed = await Sentry.flush(5000);
if (!flushed) {
  console.error("SDK 未在超时时间内完成上报");
}

const captured = await Promise.race([
  capture,
  new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
]);

server.close();

if (!captured) {
  throw new Error("未在超时时间内收到 Envelope 请求");
}

const headerLines = Object.entries(captured.headers)
  .filter(([, value]) => value !== undefined)
  .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : value}`);

const sample = [`${captured.method} ${captured.url}`, ...headerLines, "", captured.body].join("\n");

await mkdir(dirname(samplePath), { recursive: true });
await writeFile(samplePath, `${sample.endsWith("\n") ? sample : `${sample}\n`}`, "utf8");

console.log(
  [
    `已写入 ${samplePath}`,
    `压缩: ${captured.compressed ? `gzip (${captured.compressedBytes} 字节)` : "无"}`,
    `解压后: ${captured.body.length} 字符`,
    `items: ${describeItems(captured.body).join(", ")}`,
  ].join("\n"),
);

function describeItems(body: string): string[] {
  const items: string[] = [];
  let cursor = body.indexOf("\n");
  if (cursor === -1) {
    return items;
  }
  cursor += 1;

  while (cursor < body.length) {
    const headerEnd = body.indexOf("\n", cursor);
    const headerLine = body.slice(cursor, headerEnd === -1 ? body.length : headerEnd);
    if (headerLine.trim() === "") {
      cursor = headerEnd === -1 ? body.length : headerEnd + 1;
      continue;
    }

    const header = JSON.parse(headerLine) as { type?: string; length?: number };
    const label = header.type ?? "(未声明)";
    items.push(typeof header.length === "number" ? `${label}(${header.length}B)` : label);

    if (headerEnd === -1) {
      break;
    }
    cursor = headerEnd + 1;

    if (typeof header.length === "number") {
      cursor += header.length;
      if (body[cursor] === "\n") {
        cursor += 1;
      }
      continue;
    }

    const payloadEnd = body.indexOf("\n\n", cursor);
    cursor = payloadEnd === -1 ? body.length : payloadEnd + 2;
  }

  return items;
}
