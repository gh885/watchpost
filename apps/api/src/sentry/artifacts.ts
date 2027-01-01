import {
  ARTIFACTS_CHUNK_BYTES,
  ARTIFACTS_CHUNKS_PER_REQUEST,
  ARTIFACTS_MAX_BUNDLE_BYTES,
  ARTIFACTS_MAX_REQUEST_BYTES,
  ChecksumSchema,
} from "@watchpost/artifacts"
import { ArtifactStore } from "@watchpost/artifacts/db"
import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Option, Schema, Stream } from "effect"
import { Digest } from "effect/crypto"
import { HttpServerRequest, Multipart } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import { CurrentOrganizationAccess } from "../auth/authorization.ts"
import { requireProjectWrite } from "../auth/organization.ts"
import { assertScope } from "../auth/scopes.ts"
import { sentryApi } from "./api.ts"
import { resolveOrganizationProjects } from "./projects.ts"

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

export const sentryArtifactsHandlers = HttpApiBuilder.group(
  sentryApi,
  "sentryArtifacts",
  (handlers) =>
    Effect.gen(function* () {
      const store = yield* ArtifactStore
      const digest = yield* Digest.Digest

      return handlers.handleAll({
        getChunkOptions: Effect.fn("artifacts.chunkOptions")(function* ({ params, request }) {
          const access = yield* CurrentOrganizationAccess
          yield* assertScope(access.scopes, "project:read")
          const origin = Option.match(HttpServerRequest.toURL(request), {
            onNone: () => `http://${request.headers.host ?? "localhost"}`,
            onSome: (url) => url.origin,
          })
          return {
            url: `${origin}/api/0/organizations/${encodeURIComponent(params.organizationReference)}/chunk-upload/`,
            chunkSize: ARTIFACTS_CHUNK_BYTES,
            chunksPerRequest: ARTIFACTS_CHUNKS_PER_REQUEST,
            maxFileSize: ARTIFACTS_MAX_BUNDLE_BYTES,
            maxRequestSize: ARTIFACTS_MAX_REQUEST_BYTES,
            concurrency: 4,
            hashAlgorithm: "sha1" as const,
            compression: [],
            accept: ["artifact_bundles", "artifact_bundles_v2"],
          }
        }),
        uploadChunks: Effect.fn("artifacts.uploadChunks")(function* ({ request }) {
          const access = yield* CurrentOrganizationAccess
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
            const checksum = yield* Schema.decodeEffect(ChecksumSchema)(
              part.name.toLowerCase(),
            ).pipe(Effect.mapError(() => new InvalidError({ reason: "chunk 名不是 sha1" })))
            if ((yield* digest.digestHex(Digest.sha1, part.content)) !== checksum) {
              return yield* new InvalidError({ reason: `chunk 校验和不匹配: ${checksum}` })
            }
            chunks.push({ checksum, content: part.content })
          }
          yield* store.saveChunks(access.organizationId, chunks)
          return undefined
        }),
        assembleArtifactBundle: Effect.fn("artifacts.assembleBundle")(function* ({ payload }) {
          const access = yield* CurrentOrganizationAccess
          const projectIds = yield* resolveOrganizationProjects(
            access.organizationId,
            payload.projects,
          )
          yield* requireProjectWrite(access, projectIds)
          const result = yield* store.assemble({
            organizationId: access.organizationId,
            projectIds,
            release: Option.fromUndefinedOr(payload.version),
            dist: Option.fromUndefinedOr(payload.dist),
            checksum: payload.checksum,
            chunks: payload.chunks,
          })
          return {
            state: result.state,
            missingChunks: [...result.missingChunks],
            detail: null,
          }
        }),
        getOrganizationInfo: Effect.fn("artifacts.organizationInfo")(function* () {
          const access = yield* CurrentOrganizationAccess
          yield* assertScope(access.scopes, "project:read")
          return {
            id: access.organizationId,
            slug: access.slug,
            status: { id: "active" as const },
          }
        }),
      })
    }),
)
