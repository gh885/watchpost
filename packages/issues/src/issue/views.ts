import { NotFoundError, UnavailableError } from "@watchpost/failure"
import { Db, atDatabase, atDecode } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, asc, eq } from "drizzle-orm"
import { Effect } from "effect"

import {
  decodeSavedIssueView,
  decodeSavedIssueViews,
  encodeSavedIssueViewInsert,
  encodeSavedIssueViewUpdate,
  savedIssueViewProjection,
} from "./codecs.ts"
import type { SavedIssueViewInput } from "./model.ts"
import { savedIssueViews } from "./schema.ts"

const savedViewTarget = (projectId: ProjectId, ownerId: string, viewId: string) =>
  and(
    eq(savedIssueViews.id, viewId),
    eq(savedIssueViews.projectId, projectId),
    eq(savedIssueViews.ownerId, ownerId),
  )

export const listSavedViews = Effect.fn("IssueStore.listViews")(function* (
  projectId: ProjectId,
  ownerId: string,
) {
  const db = yield* Db
  return yield* db
    .select(savedIssueViewProjection)
    .from(savedIssueViews)
    .where(and(eq(savedIssueViews.projectId, projectId), eq(savedIssueViews.ownerId, ownerId)))
    .orderBy(asc(savedIssueViews.createdAt), asc(savedIssueViews.id))
    .pipe(atDatabase, Effect.flatMap(decodeSavedIssueViews))
})

export const createSavedView = Effect.fn("IssueStore.createView")(function* (
  projectId: ProjectId,
  ownerId: string,
  input: SavedIssueViewInput,
) {
  const values = yield* encodeSavedIssueViewInsert({ projectId, ownerId, ...input }).pipe(atDecode)
  const db = yield* Db
  const [row] = yield* db
    .insert(savedIssueViews)
    .values(values)
    .returning(savedIssueViewProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new UnavailableError({ reason: "视图写入没有返回行" })
  return yield* decodeSavedIssueView(row)
})

export const updateSavedView = Effect.fn("IssueStore.updateView")(function* (
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
  input: SavedIssueViewInput,
) {
  const values = yield* encodeSavedIssueViewUpdate(input).pipe(atDecode)
  const db = yield* Db
  const [row] = yield* db
    .update(savedIssueViews)
    .set(values)
    .where(savedViewTarget(projectId, ownerId, viewId))
    .returning(savedIssueViewProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return yield* decodeSavedIssueView(row)
})

export const deleteSavedView = Effect.fn("IssueStore.deleteView")(function* (
  projectId: ProjectId,
  ownerId: string,
  viewId: string,
) {
  const db = yield* Db
  const rows = yield* db
    .delete(savedIssueViews)
    .where(savedViewTarget(projectId, ownerId, viewId))
    .returning({ id: savedIssueViews.id })
    .pipe(atDatabase)
  return { deleted: rows.length > 0 }
})
