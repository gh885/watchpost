import {
  ARTIFACTS_CHUNK_BYTES,
  ARTIFACTS_CHUNKS_PER_REQUEST,
  ARTIFACTS_MAX_BUNDLE_BYTES,
  ARTIFACTS_MAX_REQUEST_BYTES,
  ChecksumSchema,
} from "@watchpost/artifacts"
import { ArtifactStore } from "@watchpost/artifacts/service"
import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { Digest } from "effect/crypto"
import { HttpServerRequest, HttpServerResponse, Multipart } from "effect/http"

import { requireOrganizationAccess, requireProjectWrite } from "../auth/organization.ts"
import { assertScope } from "../auth/scopes.ts"
import {
  decodeJsonBody,
  jsonResponse,
  orgRoute,
  organizationReference,
  resolveOrganizationProjects,
} from "../http/route.ts"

const AssembleBodySchema = Schema.Struct({
  checksum: ChecksumSchema,
  chunks: Schema.Array(ChecksumSchema).check(Schema.isMaxLength(200)),
  projects: Schema.Array(Schema.String).check(Schema.isBetweenLength(1, 50)),
  version: Schema.optionalKey(Schema.String),
  dist: Schema.optionalKey(Schema.String),
})

const textEncoder = new TextEncoder()

const MULTIPART_LIMITS = Multipart.limitsServices({
  maxParts: ARTIFACTS_CHUNKS_PER_REQUEST,
  maxFileSize: ARTIFACTS_CHUNK_BYTES,
  maxTotalSize: ARTIFACTS_MAX_REQUEST_BYTES,
})

const multipartFailure = (error: Multipart.MultipartError) =>
  error.reason._tag === "Parse" || error.reason._tag === "InternalError"
    ? new InvalidError({ reason: "multipart 解析失败" })
    : new TooLargeError({ reason: "chunk 请求体超过限制" })

const chunkPart = (part: Multipart.Part) =>
  Multipart.isFile(part)
    ? Effect.map(part.contentEffect, (content) => ({ name: part.name, content }))
    : Effect.succeed({ name: part.key, content: textEncoder.encode(part.value) })

const chunkOptions = Effect.fn("artifacts.chunkOptions")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const reference = yield* organizationReference
  const access = yield* requireOrganizationAccess(reference)
  yield* assertScope(access.scopes, "project:read")
  const origin = Option.match(HttpServerRequest.toURL(request), {
    onNone: () => `http://${request.headers.host ?? "localhost"}`,
    onSome: (url) => url.origin,
  })
  return jsonResponse({
    url: `${origin}/api/0/organizations/${encodeURIComponent(reference)}/chunk-upload/`,
    chunkSize: ARTIFACTS_CHUNK_BYTES,
    chunksPerRequest: ARTIFACTS_CHUNKS_PER_REQUEST,
    maxFileSize: ARTIFACTS_MAX_BUNDLE_BYTES,
    maxRequestSize: ARTIFACTS_MAX_REQUEST_BYTES,
    concurrency: 4,
    hashAlgorithm: "sha1",
    compression: [],
    accept: ["artifact_bundles", "artifact_bundles_v2"],
  })
})

const uploadChunks = Effect.fn("artifacts.uploadChunks")(function* () {
  const store = yield* ArtifactStore
  const digest = yield* Digest.Digest
  const request = yield* HttpServerRequest.HttpServerRequest
  const access = yield* requireOrganizationAccess(yield* organizationReference)
  yield* assertScope(access.scopes, "project:write")
  const parts = yield* request.multipartStream.pipe(
    Stream.mapEffect(chunkPart, { concurrency: 1 }),
    Stream.runCollect,
    Effect.mapError(multipartFailure),
    Effect.provide(MULTIPART_LIMITS),
  )
  if (parts.length === 0) return yield* new InvalidError({ reason: "请求里没有 chunk" })
  const chunks = []
  for (const part of parts) {
    const checksum = yield* Schema.decodeEffect(ChecksumSchema)(part.name.toLowerCase()).pipe(
      Effect.mapError(() => new InvalidError({ reason: "chunk 名不是 sha1" })),
    )
    if ((yield* digest.digestHex(Digest.sha1, part.content)) !== checksum) {
      return yield* new InvalidError({ reason: `chunk 校验和不匹配: ${checksum}` })
    }
    chunks.push({ checksum, content: part.content })
  }
  yield* store.saveChunks(access.organizationId, chunks)
  return HttpServerResponse.empty()
})

const assembleBundle = Effect.fn("artifacts.assembleBundle")(function* () {
  const store = yield* ArtifactStore
  const access = yield* requireOrganizationAccess(yield* organizationReference)
  const body = yield* decodeJsonBody(AssembleBodySchema, "请求体不符合 assemble 格式")
  const projectIds = yield* resolveOrganizationProjects(access.organizationId, body.projects)
  yield* requireProjectWrite(access, projectIds)
  const result = yield* store.assemble({
    organizationId: access.organizationId,
    projectIds,
    release: Option.fromUndefinedOr(body.version),
    dist: Option.fromUndefinedOr(body.dist),
    checksum: body.checksum,
    chunks: body.chunks,
  })
  return jsonResponse({
    state: result.state,
    missingChunks: [...result.missingChunks],
    detail: null,
  })
})

const organizationInfo = Effect.fn("artifacts.organizationInfo")(function* () {
  const access = yield* requireOrganizationAccess(yield* organizationReference)
  yield* assertScope(access.scopes, "project:read")
  return jsonResponse({ id: access.organizationId, slug: access.slug, status: { id: "active" } })
})

export const artifactRoutes = Layer.mergeAll(
  orgRoute("GET", "/chunk-upload/", chunkOptions()),
  orgRoute("POST", "/chunk-upload/", uploadChunks()),
  orgRoute("POST", "/artifactbundle/assemble/", assembleBundle()),
  orgRoute("GET", "/", organizationInfo()),
)
