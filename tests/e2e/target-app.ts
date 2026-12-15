import { createHash } from "node:crypto"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { resolve } from "node:path"

import { Effect, Schema } from "effect"
import { build } from "esbuild"
import { zipSync } from "fflate"

const TARGET_ENTRY_PATH = resolve(import.meta.dirname, "target-entry.ts")

const DEBUG_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"

const AssembleResponseSchema = Schema.Struct({
  state: Schema.Literals(["not_found", "created", "assembling", "ok", "error"]),
  missingChunks: Schema.Array(Schema.String),
  detail: Schema.NullOr(Schema.String),
})

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const parseJsonObject = (text: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Source Map JSON 必须是对象")
  }
  return Object.fromEntries(Object.entries(parsed))
}

const sha1Hex = (bytes: Uint8Array): string => createHash("sha1").update(bytes).digest("hex")

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

const debugIdBanner = (debugId: string): string =>
  `!function(){try{var e="undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof globalThis?globalThis:"undefined"!=typeof self?self:{},n=(new e.Error).stack;n&&(e._sentryDebugIds=e._sentryDebugIds||{},e._sentryDebugIds[n]=${stringifyJson(debugId)},e._sentryDebugIdIdentifier=${stringifyJson(`sentry-dbid-${debugId}`)})}catch(e){}}();`

const TARGET_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <title>Watchpost Browser SDK Target</title>
  </head>
  <body>
    <main id="target-app">
      <button id="crash-btn" type="button">Submit Payment</button>
    </main>
    <script src="/assets/app.min.js"></script>
  </body>
</html>
`

type BuiltBundle = {
  readonly code: Uint8Array
  readonly sourcemap: Uint8Array
  readonly debugId: string
}

const buildTargetBundle = async (): Promise<BuiltBundle> => {
  const result = await build({
    entryPoints: [TARGET_ENTRY_PATH],
    bundle: true,
    minify: true,
    sourcemap: "external",
    sourcesContent: true,
    format: "iife",
    target: "es2022",
    write: false,
    outfile: "assets/app.min.js",
    banner: {
      js: debugIdBanner(DEBUG_ID),
    },
    footer: {
      js: `//# debugId=${DEBUG_ID}`,
    },
  })

  const jsFile = result.outputFiles.find((file) => file.path.endsWith("app.min.js"))
  const mapFile = result.outputFiles.find((file) => file.path.endsWith("app.min.js.map"))
  if (jsFile === undefined || mapFile === undefined) {
    throw new Error("esbuild 未产出 app.min.js 或 app.min.js.map")
  }

  const parsedMap = parseJsonObject(mapFile.text)
  parsedMap.debugId = DEBUG_ID
  const sourcemap = new TextEncoder().encode(stringifyJson(parsedMap))

  return {
    code: jsFile.contents,
    sourcemap,
    debugId: DEBUG_ID,
  }
}

export type TargetAppController = {
  readonly url: string
  readonly debugId: string
  readonly uploadSourceMaps: (options: {
    readonly apiUrl: string
    readonly token: string
    readonly organizationSlug: string
    readonly projectSlug: string
    readonly release: string
  }) => Promise<void>
}

export const acquireTargetApp = Effect.acquireRelease(
  Effect.promise(async () => {
    const bundle = await buildTargetBundle()
    const server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const path = request.url ?? "/"
      if (path === "/" || path === "/index.html") {
        response.statusCode = 200
        response.setHeader("content-type", "text/html; charset=utf-8")
        response.end(TARGET_HTML)
        return
      }
      if (path === "/assets/app.min.js") {
        response.statusCode = 200
        response.setHeader("content-type", "application/javascript; charset=utf-8")
        response.end(bundle.code)
        return
      }
      response.statusCode = 404
      response.end("not found")
    })

    const port = await new Promise<number>((resolvePort, rejectPort) => {
      server.on("error", rejectPort)
      server.listen(0, "127.0.0.1", () => {
        const address = server.address()
        if (address === null || typeof address === "string") {
          rejectPort(new Error("无法获取目标应用测试端口"))
          return
        }
        resolvePort(address.port)
      })
    })

    const uploadSourceMaps = async (options: {
      readonly apiUrl: string
      readonly token: string
      readonly organizationSlug: string
      readonly projectSlug: string
      readonly release: string
    }): Promise<void> => {
      const manifest = new TextEncoder().encode(
        stringifyJson({
          org: options.organizationSlug,
          project: options.projectSlug,
          release: options.release,
          files: {
            "_/_/assets/app.min.js.map": {
              url: "~/assets/app.min.js.map",
              type: "source_map",
              headers: { "debug-id": bundle.debugId },
            },
          },
        }),
      )
      const archive = zipSync({
        "manifest.json": manifest,
        "_/_/assets/app.min.js.map": bundle.sourcemap,
      })
      const checksum = sha1Hex(archive)
      const chunkHash = sha1Hex(archive)
      const authHeaders = { authorization: `Bearer ${options.token}` }

      const form = new FormData()
      form.append("file", new Blob([toArrayBuffer(archive)]), chunkHash)
      const uploadResponse = await fetch(
        `${options.apiUrl}/api/0/organizations/${options.organizationSlug}/chunk-upload/`,
        {
          method: "POST",
          headers: authHeaders,
          body: form,
        },
      )
      if (uploadResponse.status !== 204) {
        const body = await uploadResponse.text()
        throw new Error(`分片上传失败：HTTP ${uploadResponse.status} ${body}`)
      }

      const assembleResponse = await fetch(
        `${options.apiUrl}/api/0/organizations/${options.organizationSlug}/artifactbundle/assemble/`,
        {
          method: "POST",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: stringifyJson({
            checksum,
            chunks: [chunkHash],
            projects: [options.projectSlug],
            version: options.release,
          }),
        },
      )
      const assembleText = await assembleResponse.text()
      if (assembleResponse.status < 200 || assembleResponse.status >= 300) {
        throw new Error(`产物组装失败：HTTP ${assembleResponse.status} ${assembleText}`)
      }
      const assembled = await Effect.runPromise(
        Schema.decodeEffect(Schema.fromJsonString(AssembleResponseSchema))(assembleText),
      )
      if (assembled.state !== "created" && assembled.state !== "ok") {
        throw new Error(`产物组装状态异常：${assembled.state} (${assembled.detail ?? ""})`)
      }
    }

    return {
      controller: {
        url: `http://127.0.0.1:${port}`,
        debugId: bundle.debugId,
        uploadSourceMaps,
      } satisfies TargetAppController,
      close: () =>
        new Promise<void>((done) => {
          server.closeAllConnections()
          server.close(() => {
            done()
          })
        }),
    }
  }),
  (handle) => Effect.promise(() => handle.close()).pipe(Effect.ignore),
).pipe(Effect.map((handle) => handle.controller))
