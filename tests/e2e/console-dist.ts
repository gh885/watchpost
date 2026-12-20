import { readdir, readFile, rm } from "node:fs/promises"
import { extname, join, resolve } from "node:path"

import { acquireLoopbackServer } from "@watchpost/testing/http"
import { Effect } from "effect"
import { build } from "vite-plus"

const ROOT = resolve(import.meta.dirname, "../..")
const CONSOLE_DIR = resolve(ROOT, "apps/console")
const E2E_CONSOLE_DIST = resolve(ROOT, "node_modules/.cache/watchpost-e2e-console")
const E2E_API_PLACEHOLDER = "http://watchpost-e2e-api.invalid"

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

const REWRITABLE_EXTS = new Set([".html", ".js", ".mjs"])

type StaticAsset = { readonly contentType: string; readonly body: Buffer }

const collectAssets = async (
  dir: string,
  prefix: string,
  apiUrl: string,
  out: Map<string, StaticAsset>,
): Promise<void> => {
  const entries = await readdir(dir, { withFileTypes: true })
  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(dir, entry.name)
      const routePath = `${prefix}/${entry.name}`
      if (entry.isDirectory()) {
        await collectAssets(fullPath, routePath, apiUrl, out)
        return
      }
      const ext = extname(entry.name)
      const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream"
      const body = REWRITABLE_EXTS.has(ext)
        ? Buffer.from((await readFile(fullPath, "utf8")).replaceAll(E2E_API_PLACEHOLDER, apiUrl))
        : await readFile(fullPath)
      out.set(routePath, { contentType, body })
    }),
  )
}

export const buildConsoleDist = async (): Promise<void> => {
  await build({
    configFile: resolve(CONSOLE_DIR, "vite.config.ts"),
    root: CONSOLE_DIR,
    logLevel: "error",
    define: {
      "import.meta.env.VITE_API_BASE_URL": JSON.stringify(E2E_API_PLACEHOLDER),
    },
    build: {
      outDir: E2E_CONSOLE_DIST,
      emptyOutDir: true,
      minify: false,
      reportCompressedSize: false,
    },
  })
}

export const removeConsoleDist = async (): Promise<void> => {
  await rm(E2E_CONSOLE_DIST, { recursive: true, force: true })
}

export const acquireStaticConsole = Effect.gen(function* () {
  const assets = new Map<string, StaticAsset>()
  const url = yield* acquireLoopbackServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname
    const exact = assets.get(pathname)
    if (exact !== undefined) {
      const headers: Record<string, string> = { "content-type": exact.contentType }
      if (pathname.startsWith("/assets/")) {
        headers["cache-control"] = "public, max-age=31536000, immutable"
      }
      response.writeHead(200, headers).end(exact.body)
      return
    }
    const index = assets.get("/index.html")
    if (index === undefined) {
      response.writeHead(503).end("console assets not loaded")
      return
    }
    response.writeHead(200, { "content-type": index.contentType }).end(index.body)
  })

  return {
    url,
    bindApiUrl: (apiUrl: string) =>
      Effect.promise(async () => {
        assets.clear()
        await collectAssets(E2E_CONSOLE_DIST, "", apiUrl, assets)
      }),
  }
})
