import { createHash } from "node:crypto"

import { assert } from "@effect/vitest"
import { StoredEventSchema } from "@watchpost/eventstore/model"
import { readFixtureBytes } from "@watchpost/testing/fixtures"
import { DateTime, Effect, Option, Schema } from "effect"
import { zipSync } from "fflate"

import { EndToEndEnv, waitUntil, withEndToEnd } from "./harness.ts"

const ChunkOptionsSchema = Schema.Struct({
  url: Schema.String,
  chunkSize: Schema.Int,
  hashAlgorithm: Schema.Literal("sha1"),
  accept: Schema.Array(Schema.String),
})

const AssembleResponseSchema = Schema.Struct({
  state: Schema.Literals(["not_found", "created", "assembling", "ok", "error"]),
  missingChunks: Schema.Array(Schema.String),
  detail: Schema.NullOr(Schema.String),
})

const ArtifactBundleListSchema = Schema.Struct({
  bundles: Schema.Array(
    Schema.Struct({
      bundleId: Schema.String,
      release: Schema.OptionFromNullOr(Schema.String),
      fileCount: Schema.Int,
      hasDebugIds: Schema.Boolean,
      debugIds: Schema.Array(Schema.String),
    }),
  ),
})

const SymbolicationErrorListSchema = Schema.Struct({
  errors: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        type: Schema.String,
        data: Schema.Record(Schema.String, Schema.Unknown),
      }),
    ),
  ),
})

const stringifyJson = (value: unknown): string => JSON.stringify(value)

const sha1Hex = (bytes: Uint8Array): string => createHash("sha1").update(bytes).digest("hex")

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

const buildEventEnvelope = (eventId: string, payload: Readonly<Record<string, unknown>>): string =>
  `${stringifyJson({ event_id: eventId })}\n${stringifyJson({ type: "event" })}\n${stringifyJson({ event_id: eventId, ...payload })}\n`

withEndToEnd("跨应用闭环：Source Map 分片上传、Debug ID 还原与缺产物诊断", (test) => {
  test.effect("按 sentry-cli 分片协议上传 zip 产物后，压缩栈通过 Debug ID 还原源码上下文", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const authHeaders = { authorization: `Bearer ${tenant.token}` }
      const debugId = "11111111-1111-4111-8111-111111111111"
      const codeFile = "https://cdn.example/assets/file.min.js"

      const options = yield* env.apiJson(
        ChunkOptionsSchema,
        `/api/0/organizations/${tenant.organizationSlug}/chunk-upload/`,
        { headers: authHeaders },
      )
      assert.strictEqual(options.hashAlgorithm, "sha1")
      assert.isTrue(options.accept.includes("artifact_bundles"))

      const sourcemap = yield* readFixtureBytes("symbolication", "standard.js.map")
      const file1 = yield* readFixtureBytes("symbolication", "file1.js")
      const file2 = yield* readFixtureBytes("symbolication", "file2.js")
      const manifest = new TextEncoder().encode(
        stringifyJson({
          org: tenant.organizationSlug,
          project: tenant.projectSlug,
          release: "web@2.0.0",
          files: {
            "_/_/assets/file.min.js.map": {
              url: "~/assets/file.min.js.map",
              type: "source_map",
              headers: { "debug-id": debugId },
            },
            "_/_/assets/foo/file1.js": {
              url: "~/assets/foo/file1.js",
              type: "source",
              headers: {},
            },
            "_/_/assets/foo/file2.js": {
              url: "~/assets/foo/file2.js",
              type: "source",
              headers: {},
            },
          },
        }),
      )

      const archive = zipSync({
        "manifest.json": manifest,
        "_/_/assets/file.min.js.map": sourcemap,
        "_/_/assets/foo/file1.js": file1,
        "_/_/assets/foo/file2.js": file2,
      })
      const checksum = sha1Hex(archive)
      const midpoint = Math.floor(archive.byteLength / 2)
      const firstChunk = archive.subarray(0, midpoint)
      const secondChunk = archive.subarray(midpoint)
      const firstChunkHash = sha1Hex(firstChunk)
      const secondChunkHash = sha1Hex(secondChunk)

      const missing = yield* env.apiJson(
        AssembleResponseSchema,
        `/api/0/organizations/${tenant.organizationSlug}/artifactbundle/assemble/`,
        {
          method: "POST",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: stringifyJson({
            checksum,
            chunks: [firstChunkHash, secondChunkHash],
            projects: [tenant.projectSlug],
            version: "web@2.0.0",
          }),
        },
      )
      assert.strictEqual(missing.state, "not_found")
      assert.deepStrictEqual(missing.missingChunks, [firstChunkHash, secondChunkHash])

      const form = new FormData()
      form.append("file", new Blob([toArrayBuffer(firstChunk)]), firstChunkHash)
      form.append("file", new Blob([toArrayBuffer(secondChunk)]), secondChunkHash)
      const uploadResponse = yield* env.apiFetch(
        `/api/0/organizations/${tenant.organizationSlug}/chunk-upload/`,
        {
          method: "POST",
          headers: authHeaders,
          body: form,
        },
      )
      assert.strictEqual(uploadResponse.status, 204, `分片上传应成功：${uploadResponse.text}`)

      const assembled = yield* env.apiJson(
        AssembleResponseSchema,
        `/api/0/organizations/${tenant.organizationSlug}/artifactbundle/assemble/`,
        {
          method: "POST",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: stringifyJson({
            checksum,
            chunks: [firstChunkHash, secondChunkHash],
            projects: [tenant.projectSlug],
            version: "web@2.0.0",
          }),
        },
      )
      assert.strictEqual(assembled.state, "created")
      assert.deepStrictEqual(assembled.missingChunks, [])

      const bundles = yield* env.apiJson(
        ArtifactBundleListSchema,
        `/api/${tenant.projectId}/artifact-bundles`,
        { headers: authHeaders },
      )
      assert.strictEqual(bundles.bundles.length, 1)
      assert.isTrue(bundles.bundles[0]?.hasDebugIds ?? false)
      assert.deepStrictEqual(bundles.bundles[0]?.debugIds, [debugId])

      const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
      const eventId = "20000000000040008000000000000001"
      const relayResponse = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
        method: "POST",
        headers: {
          "content-type": "application/x-sentry-envelope",
          "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
        },
        body: buildEventEnvelope(eventId, {
          timestamp: now,
          level: "error",
          environment: "prod",
          release: "web@2.0.0",
          debug_meta: {
            images: [{ type: "sourcemap", code_file: codeFile, debug_id: debugId }],
          },
          exception: {
            values: [
              {
                type: "Error",
                value: "boom in minified bundle",
                stacktrace: {
                  frames: [
                    { abs_path: codeFile, filename: "file.min.js", lineno: 1, colno: 1 },
                    {
                      abs_path: codeFile,
                      filename: "file.min.js",
                      lineno: 1,
                      colno: 57,
                      function: "t",
                    },
                  ],
                },
              },
            ],
          },
        }),
      })
      assert.strictEqual(relayResponse.status, 200, relayResponse.text)

      const stored = yield* waitUntil(
        "已符号化事件落库并可通过 API 读取",
        Effect.gen(function* () {
          const response = yield* env.apiFetch(`/api/${tenant.projectId}/events/${eventId}`, {
            headers: authHeaders,
          })
          if (response.status === 404) return Option.none()
          if (response.status !== 200) {
            return yield* Effect.die(
              new Error(`查询已符号化事件失败：HTTP ${response.status} ${response.text}`),
            )
          }
          const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(StoredEventSchema))(
            response.text,
          ).pipe(Effect.orDie)
          return Option.some(decoded)
        }),
      )

      const frames = stored.event.exception?.values[0]?.stacktrace?.frames ?? []
      assert.strictEqual(frames.length, 2)
      assert.strictEqual(frames[0]?.filename, "~/assets/foo/file1.js")
      assert.strictEqual(frames[0]?.lineno, 1)
      assert.strictEqual(frames[0]?.colno, 1)
      assert.strictEqual(frames[0]?.context_line, "function add(a, b) {")
      assert.deepStrictEqual(frames[0]?.post_context, [
        '  "use strict";',
        "  return a + b;",
        "}",
        "",
      ])

      assert.strictEqual(frames[1]?.filename, "~/assets/foo/file2.js")
      assert.strictEqual(frames[1]?.function, "multiply")
      assert.strictEqual(frames[1]?.lineno, 1)
      assert.strictEqual(frames[1]?.colno, 10)
      assert.strictEqual(frames[1]?.context_line, "function multiply(a, b) {")

      const rawDiagnostics = yield* env.apiJson(
        SymbolicationErrorListSchema,
        `/api/${tenant.projectId}/events/${eventId}/json`,
        { headers: authHeaders },
      )
      assert.isUndefined(rawDiagnostics.errors, "符号化成功时 raw.errors 不应出现诊断错误")
    }),
  )

  test.effect(
    "缺少对应 Debug ID 产物时保留原始帧并在 API Raw Event 中返回 bundle_missing 诊断",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const tenant = yield* env.provisionTenant()
        const authHeaders = { authorization: `Bearer ${tenant.token}` }
        const missingDebugId = "22222222-2222-4222-8222-222222222222"
        const codeFile = "https://cdn.example/assets/missing.min.js"
        const now = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        const eventId = "20000000000040008000000000000002"

        const relayResponse = yield* env.relayFetch(`/api/${tenant.projectId}/envelope/`, {
          method: "POST",
          headers: {
            "content-type": "application/x-sentry-envelope",
            "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${tenant.publicKey}`,
          },
          body: buildEventEnvelope(eventId, {
            timestamp: now,
            level: "error",
            environment: "prod",
            debug_meta: {
              images: [{ type: "sourcemap", code_file: codeFile, debug_id: missingDebugId }],
            },
            exception: {
              values: [
                {
                  type: "Error",
                  value: "missing sourcemap bundle",
                  stacktrace: {
                    frames: [
                      { abs_path: codeFile, filename: "missing.min.js", lineno: 1, colno: 5 },
                    ],
                  },
                },
              ],
            },
          }),
        })
        assert.strictEqual(relayResponse.status, 200, relayResponse.text)

        const diagnostics = yield* waitUntil(
          "缺产物事件落库并携带 bundle_missing 诊断",
          Effect.gen(function* () {
            const response = yield* env.apiFetch(
              `/api/${tenant.projectId}/events/${eventId}/json`,
              {
                headers: authHeaders,
              },
            )
            if (response.status === 404) return Option.none()
            if (response.status !== 200) {
              return yield* Effect.die(
                new Error(`查询缺产物事件失败：HTTP ${response.status} ${response.text}`),
              )
            }
            const decoded = yield* Schema.decodeEffect(
              Schema.fromJsonString(SymbolicationErrorListSchema),
            )(response.text).pipe(Effect.orDie)
            return Option.some(decoded)
          }),
        )

        assert.deepStrictEqual(diagnostics.errors, [
          {
            type: "bundle_missing",
            data: {
              filename: codeFile,
              debug_id: missingDebugId,
            },
          },
        ])
      }),
  )
})
