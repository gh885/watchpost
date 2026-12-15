import {
  ARTIFACTS_CHUNK_BYTES,
  ARTIFACTS_CHUNKS_PER_REQUEST,
  ARTIFACTS_MAX_BUNDLE_BYTES,
  ARTIFACTS_MAX_REQUEST_BYTES,
  ChecksumSchema,
} from "@watchpost/artifacts"
import { ArtifactStore } from "@watchpost/artifacts/service"
import { DeniedError, InvalidError, TooLargeError } from "@watchpost/failure"
import { type OrganizationId, type ProjectId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { Digest } from "effect/crypto"
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
  HttpServerRespondable,
  Multipart,
} from "effect/http"

import { requireOrganizationAccess, requireProjectWrite } from "../auth/organization.ts"

const ORGANIZATION_REF = "organizationReference"

const CHUNK_UPLOAD_ACCEPT = ["artifact_bundles", "artifact_bundles_v2"]

const AssembleBodySchema = Schema.Struct({
  checksum: ChecksumSchema,
  chunks: Schema.Array(ChecksumSchema),
  projects: Schema.Array(Schema.String).check(Schema.isBetweenLength(1, 50)),
  version: Schema.optionalKey(Schema.String),
  dist: Schema.optionalKey(Schema.String),
})

const decodeBody = Schema.decodeEffect(Schema.fromJsonString(AssembleBodySchema))

const invalid = (reason: string) => new InvalidError({ reason })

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
    : Effect.succeed({ name: part.key, content: new TextEncoder().encode(part.value) })

const toResponse = <E, R>(effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  effect.pipe(
    Effect.catch((error) =>
      HttpServerRespondable.isRespondable(error)
        ? HttpServerRespondable.toResponse(error)
        : Effect.die(error),
    ),
  )

const organizationReference = Effect.map(
  HttpRouter.RouteContext,
  (route) => route.params[ORGANIZATION_REF] ?? "",
)

const originOf = (request: HttpServerRequest.HttpServerRequest) => {
  const forwarded = request.headers["x-forwarded-proto"]
  const scheme = forwarded === undefined || forwarded === "" ? "http" : forwarded
  const host = request.headers.host ?? "localhost"
  return `${scheme}://${host}`
}

const chunkOptions = Effect.fn("artifacts.chunkOptions")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const reference = yield* organizationReference
  yield* requireOrganizationAccess(reference)
  return HttpServerResponse.jsonUnsafe({
    url: `${originOf(request)}/api/0/organizations/${encodeURIComponent(reference)}/chunk-upload/`,
    chunkSize: ARTIFACTS_CHUNK_BYTES,
    chunksPerRequest: ARTIFACTS_CHUNKS_PER_REQUEST,
    maxFileSize: ARTIFACTS_MAX_BUNDLE_BYTES,
    maxRequestSize: ARTIFACTS_MAX_REQUEST_BYTES,
    concurrency: 4,
    hashAlgorithm: "sha1",
    compression: [],
    accept: CHUNK_UPLOAD_ACCEPT,
  })
})

const uploadChunks = Effect.fn("artifacts.uploadChunks")(function* () {
  const store = yield* ArtifactStore
  const digest = yield* Digest.Digest
  const request = yield* HttpServerRequest.HttpServerRequest
  const reference = yield* organizationReference
  const access = yield* requireOrganizationAccess(reference)
  if (!access.scopes.includes("project:write"))
    return yield* new DeniedError({ detail: "缺少 scope: project:write" })
  const parts = yield* request.multipartStream.pipe(
    Stream.mapEffect(chunkPart, { concurrency: 1 }),
    Stream.runCollect,
    Effect.mapError(multipartFailure),
    Effect.provide(MULTIPART_LIMITS),
  )
  if (parts.length === 0) return yield* invalid("请求里没有 chunk")
  const chunks = []
  for (const part of parts) {
    const checksum = yield* Schema.decodeEffect(ChecksumSchema)(part.name.toLowerCase()).pipe(
      Effect.mapError(() => invalid("chunk 名不是 sha1")),
    )
    const actual = yield* digest.digestHex(Digest.sha1, part.content)
    if (actual !== checksum) return yield* invalid(`chunk 校验和不匹配: ${checksum}`)
    chunks.push({ checksum, content: part.content })
  }
  yield* store.saveChunks(access.organizationId, chunks)
  return HttpServerResponse.empty()
})

const resolveProjects = Effect.fn("artifacts.resolveProjects")(function* (
  organizationId: OrganizationId,
  requested: readonly string[],
) {
  const projects = yield* ProjectStore
  const available = yield* projects.list(organizationId)
  const resolved: ProjectId[] = []
  for (const reference of requested) {
    const found = available.find(
      (project) => project.projectId === reference || project.slug === reference,
    )
    if (found === undefined) return yield* invalid(`项目不存在: ${reference}`)
    resolved.push(found.projectId)
  }
  return resolved
})

const assembleBundle = Effect.fn("artifacts.assembleBundle")(function* () {
  const store = yield* ArtifactStore
  const request = yield* HttpServerRequest.HttpServerRequest
  const reference = yield* organizationReference
  const access = yield* requireOrganizationAccess(reference)
  const text = yield* request.text
  const body = yield* decodeBody(text).pipe(
    Effect.mapError(() => invalid("请求体不符合 assemble 格式")),
  )
  const projectIds = yield* resolveProjects(access.organizationId, body.projects)
  yield* requireProjectWrite(access, projectIds)
  const result = yield* store.assemble({
    organizationId: access.organizationId,
    projectIds,
    release: Option.fromUndefinedOr(body.version),
    dist: Option.fromUndefinedOr(body.dist),
    checksum: body.checksum,
    chunks: body.chunks,
  })
  return HttpServerResponse.jsonUnsafe({
    state: result.state,
    missingChunks: [...result.missingChunks],
    detail: null,
  })
})

const organizationInfo = Effect.fn("artifacts.organizationInfo")(function* () {
  const reference = yield* organizationReference
  const access = yield* requireOrganizationAccess(reference)
  return HttpServerResponse.jsonUnsafe({
    id: access.organizationId,
    slug: access.slug,
    status: { id: "active" },
  })
})

export const artifactRoutes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/chunk-upload/`,
    toResponse(chunkOptions()),
  ),
  HttpRouter.add(
    "POST",
    `/api/0/organizations/:${ORGANIZATION_REF}/chunk-upload/`,
    toResponse(uploadChunks()),
  ),
  HttpRouter.add(
    "POST",
    `/api/0/organizations/:${ORGANIZATION_REF}/artifactbundle/assemble/`,
    toResponse(assembleBundle()),
  ),
  HttpRouter.add(
    "GET",
    `/api/0/organizations/:${ORGANIZATION_REF}/`,
    toResponse(organizationInfo()),
  ),
)
