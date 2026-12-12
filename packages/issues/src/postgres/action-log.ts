import { CorruptError, UnavailableError } from "@watchpost/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Db, epochOf, toDate, type Queryable } from "@watchpost/postgres"
import { and, asc, count, eq, gte, sql } from "drizzle-orm"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import {
  ActionLog,
  ActionSourceSchema,
  COMMIT_WINDOW_SECONDS,
  IssueActionSchema,
  IssueActionTypeSchema,
  type ActionPosition,
  type ReadOptions,
  type RecordActionInput,
  type RecordedAction,
} from "../action-log.ts"
import { actionLogCursors, issueActionLog } from "./action-schema.ts"

const toUnavailable = (cause: unknown) => new UnavailableError({ cause })

const toCorrupt = (cause: unknown) => new CorruptError({ cause })

const decodeAction = Schema.decodeUnknownEffect(IssueActionSchema)

const actionRowSchema = Schema.Struct({
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  projectId: ProjectIdSchema,
  type: IssueActionTypeSchema,
  source: ActionSourceSchema,
  actorId: Schema.OptionFromNullOr(Schema.String),
  data: Schema.Record(Schema.String, Schema.Unknown),
  occurredAt: Schema.Finite,
})

const decodeActionRow = Schema.decodeUnknownEffect(actionRowSchema)

const encodeAction = Schema.encodeEffect(IssueActionSchema)

export const recordAction = Effect.fn("issues.recordAction")(function* (
  db: Queryable,
  input: RecordActionInput,
) {
  const { type, ...data } = yield* encodeAction(input.action).pipe(Effect.mapError(toCorrupt))
  yield* db
    .insert(issueActionLog)
    .values({
      projectId: input.projectId,
      issueId: input.action.issueId,
      type,
      source: input.source,
      actorId: Option.getOrNull(input.actorId),
      data,
    })
    .pipe(Effect.mapError(toUnavailable))
})

export const readActions = Effect.fn("issues.readActions")(function* (
  db: Queryable,
  options: ReadOptions,
) {
  const settledBefore = toDate(
    DateTime.toEpochMillis(yield* DateTime.now) / 1000 - COMMIT_WINDOW_SECONDS,
  )
  const rows = yield* db
    .select({
      id: issueActionLog.id,
      projectId: issueActionLog.projectId,
      type: issueActionLog.type,
      source: issueActionLog.source,
      actorId: issueActionLog.actorId,
      data: issueActionLog.data,
      occurredAt: epochOf(issueActionLog.occurredAt),
    })
    .from(issueActionLog)
    .where(
      and(
        sql`${issueActionLog.occurredAt} < ${settledBefore}`,
        Option.match(options.cursor, {
          onNone: () => undefined,
          onSome: (position: ActionPosition) =>
            sql`(${issueActionLog.occurredAt}, ${issueActionLog.id}) > (${toDate(position.occurredAt)}, ${position.id})`,
        }),
      ),
    )
    .orderBy(asc(issueActionLog.occurredAt), asc(issueActionLog.id))
    .limit(options.limit)
    .pipe(Effect.mapError(toUnavailable))
  return yield* Effect.forEach(
    rows,
    (row) =>
      decodeActionRow(row).pipe(
        Effect.mapError(toCorrupt),
        Effect.flatMap((decoded) =>
          decodeAction({ ...decoded.data, type: decoded.type }).pipe(
            Effect.mapError(toCorrupt),
            Effect.map((action): RecordedAction => ({
              position: { occurredAt: decoded.occurredAt, id: decoded.id },
              projectId: decoded.projectId,
              actorId: decoded.actorId,
              source: decoded.source,
              action,
            })),
          ),
        ),
      ),
    { concurrency: 1 },
  )
})

export const countOccurrences = Effect.fn("issues.countOccurrences")(function* (
  db: Queryable,
  issueId: string,
  since: number,
) {
  const rows = yield* db
    .select({ value: count() })
    .from(issueActionLog)
    .where(
      and(
        eq(issueActionLog.issueId, issueId),
        eq(issueActionLog.type, "event_counted"),
        gte(issueActionLog.occurredAt, toDate(since)),
      ),
    )
    .pipe(Effect.mapError(toUnavailable))
  return rows[0]?.value ?? 0
})

export const readCursor = Effect.fn("issues.readActionCursor")(function* (
  db: Queryable,
  name: string,
) {
  const rows = yield* db
    .select({
      occurredAt: epochOf(actionLogCursors.occurredAt),
      actionId: actionLogCursors.actionId,
    })
    .from(actionLogCursors)
    .where(eq(actionLogCursors.name, name))
    .limit(1)
    .pipe(Effect.mapError(toUnavailable))
  const row = rows[0]
  if (row === undefined) return Option.none<ActionPosition>()
  return Option.some({ occurredAt: row.occurredAt, id: row.actionId })
})

export const advanceCursor = Effect.fn("issues.advanceActionCursor")(function* (
  db: Queryable,
  name: string,
  position: ActionPosition,
) {
  const values = { occurredAt: toDate(position.occurredAt), actionId: position.id }
  yield* db
    .insert(actionLogCursors)
    .values({ name, ...values })
    .onConflictDoUpdate({
      target: actionLogCursors.name,
      set: { ...values, updatedAt: sql`now()` },
    })
    .pipe(Effect.mapError(toUnavailable))
})

export const postgres = Layer.succeed(
  ActionLog,
  ActionLog.of({
    read: Effect.fn("ActionLog.read")(function* (options) {
      return yield* readActions(yield* Db, options)
    }),
    cursor: Effect.fn("ActionLog.cursor")(function* (name) {
      return yield* readCursor(yield* Db, name)
    }),
    countOccurrences: Effect.fn("ActionLog.countOccurrences")(function* (issueId, since) {
      return yield* countOccurrences(yield* Db, issueId, since)
    }),
    advance: Effect.fn("ActionLog.advance")(function* (name, position) {
      return yield* advanceCursor(yield* Db, name, position)
    }),
  }),
)
