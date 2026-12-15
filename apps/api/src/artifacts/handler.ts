import { ArtifactStore } from "@watchpost/artifacts/service"
import {
  type ArtifactBundle,
  type ArtifactBundleArgs,
  type ArtifactBundleDetail,
  type ArtifactBundleFile,
  CurrentProject,
  type ListArtifactBundlesArgs,
} from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"

const view = (bundle: {
  readonly bundleId: string
  readonly release: string | null
  readonly dist: string | null
  readonly fileCount: number
  readonly size: number
  readonly hasDebugIds: boolean
  readonly debugIds: readonly string[]
  readonly dateUploaded: number
  readonly expiresAt: number
}): ArtifactBundle => ({
  bundleId: bundle.bundleId,
  release: Option.fromNullishOr(bundle.release),
  dist: Option.fromNullishOr(bundle.dist),
  fileCount: bundle.fileCount,
  size: bundle.size,
  hasDebugIds: bundle.hasDebugIds,
  debugIds: [...bundle.debugIds],
  dateUploaded: bundle.dateUploaded,
  expiresAt: bundle.expiresAt,
})

const fileView = (file: {
  readonly path: string
  readonly url: string
  readonly type: ArtifactBundleFile["type"]
  readonly debugId: string | null
  readonly size: number
}): ArtifactBundleFile => ({
  path: file.path,
  url: file.url,
  type: file.type,
  debugId: Option.fromNullishOr(file.debugId),
  size: file.size,
})

export const listArtifactBundles = Effect.fn("artifacts.listBundles")(function* ({
  query,
}: ListArtifactBundlesArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ArtifactStore
  const listed = yield* store.listBundles({
    projectId,
    query: Option.fromUndefinedOr(query.query),
    cursor: Option.fromUndefinedOr(query.cursor),
    limit: query.limit ?? 25,
  })
  return { bundles: listed.bundles.map(view), nextCursor: listed.nextCursor }
})

export const getArtifactBundle = Effect.fn("artifacts.getBundle")(function* ({
  params,
}: ArtifactBundleArgs) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ArtifactStore
  const detail = yield* store.bundleDetail(projectId, params.bundleId)
  if (Option.isNone(detail)) return yield* new NotFoundError({ detail: "产物不存在" })
  const bundle = detail.value
  return {
    bundle: view(bundle.summary),
    files: bundle.entries.map(fileView),
  } satisfies ArtifactBundleDetail
})

export const deleteArtifactBundle = Effect.fn("artifacts.deleteBundle")(function* ({
  params,
}: ArtifactBundleArgs) {
  yield* requireScope("project:write")
  const projectId = yield* CurrentProject
  const store = yield* ArtifactStore
  const deleted = yield* store.deleteBundle(projectId, params.bundleId)
  if (!deleted) return yield* new NotFoundError({ detail: "产物不存在" })
  return { deleted }
})
