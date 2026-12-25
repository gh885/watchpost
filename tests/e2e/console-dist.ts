import { createHash, type Hash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { extname, join, resolve } from "node:path"

import { acquireLoopbackServer } from "@watchpost/testing/http"
import { Effect } from "effect"
import { build } from "vite-plus"

const ROOT = resolve(import.meta.dirname, "../..")
const CONSOLE_DIR = resolve(ROOT, "apps/console")
const PACKAGES_DIR = resolve(ROOT, "packages")
const E2E_CONSOLE_DIST = resolve(ROOT, "node_modules/.cache/watchpost-e2e-console")
const E2E_DIGEST_FILE = join(E2E_CONSOLE_DIST, ".digest")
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

const hashPath = (hash: Hash, target: string, label: string): void => {
  if (!existsSync(target)) return
  const sorted = readdirSync(target, { withFileTypes: true }).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )
  for (const entry of sorted) {
    const fullPath = join(target, entry.name)
    const entryLabel = `${label}/${entry.name}`
    if (entry.isDirectory()) {
      hashPath(hash, fullPath, entryLabel)
    } else if (entry.isFile()) {
      hash.update(entryLabel).update("\0").update(readFileSync(fullPath)).update("\0")
    }
  }
}

const computeConsoleDigest = (): string => {
  const hash = createHash("sha256")
  hash.update(E2E_API_PLACEHOLDER).update("\0")
  for (const file of [
    join(CONSOLE_DIR, "index.html"),
    join(CONSOLE_DIR, "package.json"),
    join(CONSOLE_DIR, "vite.config.ts"),
    join(ROOT, "pnpm-lock.yaml"),
  ]) {
    if (existsSync(file)) {
      hash.update(file).update("\0").update(readFileSync(file)).update("\0")
    }
  }
  hashPath(hash, join(CONSOLE_DIR, "src"), "console/src")
  hashPath(hash, join(CONSOLE_DIR, "public"), "console/public")
  const packages = readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted()
  for (const pkg of packages) {
    hashPath(hash, join(PACKAGES_DIR, pkg, "src"), `packages/${pkg}/src`)
  }
  return hash.digest("hex")
}

const collectAssets = async (
  dir: string,
  prefix: string,
  apiUrl: string,
  out: Map<string, StaticAsset>,
): Promise<void> => {
  const entries = await readdir(dir, { withFileTypes: true })
  await Promise.all(
    entries.map(async (entry) => {
      if (entry.name === ".digest") return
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
  const digest = computeConsoleDigest()
  if (existsSync(E2E_DIGEST_FILE) && existsSync(join(E2E_CONSOLE_DIST, "index.html"))) {
    const cached = (await readFile(E2E_DIGEST_FILE, "utf8")).trim()
    if (cached === digest) return
  }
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
  await writeFile(E2E_DIGEST_FILE, digest, "utf8")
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
