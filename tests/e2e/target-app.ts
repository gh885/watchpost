import { resolve } from "node:path"

import { acquireLoopbackServer } from "@watchpost/testing/http"
import { Effect } from "effect"
import { build } from "esbuild"

import { uploadAndAssembleBundle } from "../shared/artifacts.ts"

const TARGET_ENTRY_PATH = resolve(import.meta.dirname, "target-entry.ts")
const DEBUG_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"

const parseJsonObject = (text: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Source Map JSON 必须是对象")
  }
  return Object.fromEntries(Object.entries(parsed))
}

const debugIdBanner = (debugId: string): string =>
  `!function(){try{var e="undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof globalThis?globalThis:"undefined"!=typeof self?self:{},n=(new e.Error).stack;n&&(e._sentryDebugIds=e._sentryDebugIds||{},e._sentryDebugIds[n]=${JSON.stringify(debugId)},e._sentryDebugIdIdentifier=${JSON.stringify(`sentry-dbid-${debugId}`)})}catch(e){}}();`

const TARGET_HTML = `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8" /><title>Watchpost Browser SDK Target</title></head>
  <body>
    <main id="target-app"><button id="crash-btn" type="button">Submit Payment</button></main>
    <script src="/assets/app.min.js"></script>
  </body>
</html>
`

const buildTargetBundle = async () => {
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
    banner: { js: debugIdBanner(DEBUG_ID) },
    footer: { js: `//# debugId=${DEBUG_ID}` },
  })
  const jsFile = result.outputFiles.find((f) => f.path.endsWith("app.min.js"))
  const mapFile = result.outputFiles.find((f) => f.path.endsWith("app.min.js.map"))
  if (jsFile === undefined || mapFile === undefined)
    throw new Error("esbuild 未产出 app.min.js 或 app.min.js.map")
  const parsedMap = parseJsonObject(mapFile.text)
  parsedMap.debugId = DEBUG_ID
  return {
    code: jsFile.contents,
    sourcemap: new TextEncoder().encode(JSON.stringify(parsedMap)),
    debugId: DEBUG_ID,
  }
}

export const acquireTargetApp = Effect.gen(function* () {
  const bundle = yield* Effect.promise(() => buildTargetBundle())
  const url = yield* acquireLoopbackServer((req, res) => {
    const path = req.url ?? "/"
    if (path === "/" || path === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(TARGET_HTML)
    } else if (path === "/assets/app.min.js") {
      res
        .writeHead(200, { "content-type": "application/javascript; charset=utf-8" })
        .end(bundle.code)
    } else {
      res.writeHead(404).end("not found")
    }
  })

  return {
    url,
    debugId: bundle.debugId,
    uploadSourceMaps: (options: {
      readonly apiUrl: string
      readonly token: string
      readonly organizationSlug: string
      readonly projectSlug: string
      readonly release: string
    }) =>
      uploadAndAssembleBundle({
        ...options,
        files: [
          {
            archivePath: "_/_/assets/app.min.js.map",
            url: "~/assets/app.min.js.map",
            type: "source_map",
            headers: { "debug-id": bundle.debugId },
            content: bundle.sourcemap,
          },
        ],
      }),
  }
})

export type TargetAppController = Effect.Success<typeof acquireTargetApp>
