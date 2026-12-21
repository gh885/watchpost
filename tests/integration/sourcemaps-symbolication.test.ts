import { assert } from "@effect/vitest"
import { ChunkOptionsSchema } from "@watchpost/artifacts"
import { ArtifactBundleSchema } from "@watchpost/contract"
import { listSchema, nowSeconds } from "@watchpost/testing/effect"
import { readFixtureBytes } from "@watchpost/testing/fixtures"
import { Effect, Schema } from "effect"

import {
  AssembleResponseSchema,
  buildArtifactArchive,
  buildChunkUploadForm,
} from "../shared/artifacts.ts"
import { buildEventEnvelope, errorPayload, makeEventId } from "../shared/envelope.ts"
import { EndToEndEnv, withEndToEnd } from "./harness.ts"

const BundleListSchema = listSchema("bundles", ArtifactBundleSchema)
const DiagnosticsSchema = Schema.Struct({
  errors: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ type: Schema.String, data: Schema.Record(Schema.String, Schema.Unknown) }),
    ),
  ),
})

withEndToEnd("跨应用闭环：Source Map 分片上传、Debug ID 还原与缺产物诊断", (test) => {
  test.effect("按 sentry-cli 分片协议上传 zip 产物后，压缩栈通过 Debug ID 还原源码上下文", () =>
    Effect.gen(function* () {
      const env = yield* EndToEndEnv
      const tenant = yield* env.provisionTenant()
      const client = env.forTenant(tenant)
      const debugId = "11111111-1111-4111-8111-111111111111"
      const codeFile = "https://cdn.example/assets/file.min.js"
      const orgPrefix = `/api/0/organizations/${encodeURIComponent(tenant.organizationSlug)}`

      const chunkOptions = yield* client.getJson(ChunkOptionsSchema, `${orgPrefix}/chunk-upload/`)
      assert.strictEqual(chunkOptions.hashAlgorithm, "sha1")
      assert.isTrue(chunkOptions.accept.includes("artifact_bundles"))

      const [sourcemap, file1, file2] = yield* Effect.all(
        [
          readFixtureBytes("symbolication", "standard.js.map"),
          readFixtureBytes("symbolication", "file1.js"),
          readFixtureBytes("symbolication", "file2.js"),
        ],
        { concurrency: "unbounded" },
      )
      const bundle = buildArtifactArchive({
        org: tenant.organizationSlug,
        project: tenant.projectSlug,
        release: "web@2.0.0",
        chunkCount: 2,
        files: [
          {
            archivePath: "_/_/assets/file.min.js.map",
            url: "~/assets/file.min.js.map",
            type: "source_map",
            headers: { "debug-id": debugId },
            content: sourcemap,
          },
          {
            archivePath: "_/_/assets/foo/file1.js",
            url: "~/assets/foo/file1.js",
            type: "source",
            content: file1,
          },
          {
            archivePath: "_/_/assets/foo/file2.js",
            url: "~/assets/foo/file2.js",
            type: "source",
            content: file2,
          },
        ],
      })
      const assembleBody = {
        checksum: bundle.checksum,
        chunks: bundle.chunkHashes,
        projects: [tenant.projectSlug],
        version: "web@2.0.0",
      }
      const assembleUrl = `${orgPrefix}/artifactbundle/assemble/`

      const missing = yield* client.postJson(AssembleResponseSchema, assembleUrl, assembleBody)
      assert.strictEqual(missing.state, "not_found")
      assert.deepStrictEqual(missing.missingChunks, bundle.chunkHashes)

      const upload = yield* client.fetch(`${orgPrefix}/chunk-upload/`, {
        method: "POST",
        body: buildChunkUploadForm(bundle.chunks),
      })
      assert.strictEqual(upload.status, 204, `分片上传应成功：${upload.text}`)

      const assembled = yield* client.postJson(AssembleResponseSchema, assembleUrl, assembleBody)
      assert.strictEqual(assembled.state, "created")
      assert.deepStrictEqual(assembled.missingChunks, [])

      const bundles = yield* client.getJson(BundleListSchema, "/artifact-bundles")
      assert.strictEqual(bundles.bundles.length, 1)
      const savedBundle = bundles.bundles[0]
      assert.isDefined(savedBundle)
      assert.isTrue(savedBundle.hasDebugIds)
      assert.deepStrictEqual(savedBundle.debugIds, [debugId])

      const eventId = makeEventId(0x201)
      const payload = errorPayload({
        timestamp: yield* nowSeconds,
        release: "web@2.0.0",
        type: "Error",
        value: "boom in minified bundle",
        extra: {
          debug_meta: { images: [{ type: "sourcemap", code_file: codeFile, debug_id: debugId }] },
        },
        frames: [
          { abs_path: codeFile, filename: "file.min.js", lineno: 1, colno: 1 },
          { abs_path: codeFile, filename: "file.min.js", lineno: 1, colno: 57, function: "t" },
        ],
      })
      yield* client.sendEventOk(buildEventEnvelope(eventId, payload))

      const stored = yield* client.waitForEvent(eventId, "已符号化事件落库并可通过 API 读取")
      const frames = stored.event.exception?.values[0]?.stacktrace?.frames ?? []
      assert.strictEqual(frames.length, 2)
      const [first, second] = frames
      assert.isDefined(first)
      assert.isDefined(second)

      assert.strictEqual(first.filename, "~/assets/foo/file1.js")
      assert.strictEqual(first.lineno, 1)
      assert.strictEqual(first.colno, 1)
      assert.strictEqual(first.context_line, "function add(a, b) {")
      assert.deepStrictEqual(first.post_context, ['  "use strict";', "  return a + b;", "}", ""])

      assert.strictEqual(second.filename, "~/assets/foo/file2.js")
      assert.strictEqual(second.function, "multiply")
      assert.strictEqual(second.lineno, 1)
      assert.strictEqual(second.colno, 10)
      assert.strictEqual(second.context_line, "function multiply(a, b) {")

      const raw = yield* client.getJson(DiagnosticsSchema, `/events/${eventId}/json`)
      assert.isUndefined(raw.errors, "符号化成功时 raw.errors 不应出现诊断错误")
    }),
  )

  test.effect(
    "缺少对应 Debug ID 产物时保留原始帧并在 API Raw Event 中返回 bundle_missing 诊断",
    () =>
      Effect.gen(function* () {
        const env = yield* EndToEndEnv
        const client = env.forTenant(yield* env.provisionTenant())
        const debugId = "22222222-2222-4222-8222-222222222222"
        const codeFile = "https://cdn.example/assets/missing.min.js"
        const eventId = makeEventId(0x202)

        const payload = errorPayload({
          timestamp: yield* nowSeconds,
          type: "Error",
          value: "missing sourcemap bundle",
          extra: {
            debug_meta: { images: [{ type: "sourcemap", code_file: codeFile, debug_id: debugId }] },
          },
          frames: [{ abs_path: codeFile, filename: "missing.min.js", lineno: 1, colno: 5 }],
        })
        yield* client.sendEventOk(buildEventEnvelope(eventId, payload))

        const stored = yield* client.waitForEvent(eventId, "缺产物事件落库可读")
        const frame = stored.event.exception?.values[0]?.stacktrace?.frames[0]
        assert.isDefined(frame)
        assert.strictEqual(frame.filename, "missing.min.js")
        assert.strictEqual(frame.lineno, 1)
        assert.strictEqual(frame.colno, 5)

        const diagnostics = yield* client.waitForRawEvent(
          DiagnosticsSchema,
          eventId,
          "缺产物事件携带 bundle_missing 诊断",
        )
        assert.deepStrictEqual(diagnostics.errors, [
          { type: "bundle_missing", data: { filename: codeFile, debug_id: debugId } },
        ])
      }),
  )
})
