import { InvalidError } from "@watchpost/failure"
import {
  TxDb,
  type Queryable,
  atDatabase,
  decodeRow,
  nowEpochSeconds,
  toDate,
} from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { and, asc, count, countDistinct, eq, gte, isNotNull, lte, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { recordAction } from "../../action-log/postgres.ts"
import type { EventTable } from "../event-table.ts"
import type { IssueCategory, IssueIgnoreState, IssueStatus } from "../model.ts"
import type { IssueIgnoreInput, RecordInput } from "../service.ts"
import { issueOccurrences, issues } from "../tables.ts"
import { decodeIssueId, issueTarget } from "./audit.ts"

const decodeProjectId = decodeRow(ProjectIdSchema)

export const clearedIgnore = {
  ignoreUntil: null,
  ignoreCount: null,
  ignoreWindow: null,
  ignoreUserCount: null,
  ignoreUserWindow: null,
  ignoreState: null,
} as const

export const emptyIgnoreInput: IssueIgnoreInput = {
  duration: Option.none(),
  count: Option.none(),
  window: Option.none(),
  userCount: Option.none(),
  userWindow: Option.none(),
}

export type ExistingIgnore = {
  readonly issueCategory: IssueCategory
  readonly status: IssueStatus
  readonly lastSeen: Date
  readonly count: number
  readonly ignoreUntil: Date | null
  readonly ignoreCount: number | null
  readonly ignoreWindow: number | null
  readonly ignoreUserCount: number | null
  readonly ignoreUserWindow: number | null
  readonly ignoreState: IssueIgnoreState | null
}

export type IgnoreEventContext = {
  readonly db: Queryable
  readonly events: EventTable
  readonly projectId: ProjectId
  readonly issueId: string
  readonly existing: ExistingIgnore
  readonly input: RecordInput
  readonly nowSeconds: number
}

const ignoreSourceOf = (context: IgnoreEventContext) =>
  context.existing.issueCategory === "performance" ? issueOccurrences : context.events

const countConditionExpiredOnEvent = Effect.fnUntraced(function* (
  context: IgnoreEventContext,
  nextCount: number,
) {
  const { db, projectId, issueId, existing, input, nowSeconds } = context
  if (existing.ignoreCount === null) return false
  if (existing.ignoreWindow !== null) {
    const source = ignoreSourceOf(context)
    const start = nowSeconds - existing.ignoreWindow * 60
    const [row] = yield* db
      .select({ value: count() })
      .from(source)
      .where(
        and(
          eq(source.projectId, projectId),
          eq(source.issueId, issueId),
          gte(source.timestamp, toDate(start)),
        ),
      )
      .pipe(atDatabase)
    const current = input.timestamp >= start ? 1 : 0
    return (row?.value ?? 0) + current >= existing.ignoreCount
  }
  const baseline = existing.ignoreState?.timesSeen ?? existing.count
  return nextCount - baseline >= existing.ignoreCount
})

const userConditionExpiredOnEvent = Effect.fnUntraced(function* (context: IgnoreEventContext) {
  const { db, projectId, issueId, existing, input, nowSeconds } = context
  if (existing.ignoreUserCount === null) return false
  const source = ignoreSourceOf(context)
  const window = existing.ignoreUserWindow
  const start = window === null ? undefined : nowSeconds - window * 60
  const currentUser = Option.getOrNull(input.userKey)
  const includeCurrent = currentUser !== null && (start === undefined || input.timestamp >= start)
  const condition = and(
    eq(source.projectId, projectId),
    eq(source.issueId, issueId),
    start === undefined ? undefined : gte(source.timestamp, toDate(start)),
  )
  const currentSeen =
    currentUser === null
      ? sql<boolean>`false`
      : sql<boolean>`coalesce(bool_or(${source.userKey} = ${currentUser}), false)`
  const [row] = yield* db
    .select({ value: countDistinct(source.userKey), hasCurrent: currentSeen })
    .from(source)
    .where(condition)
    .pipe(atDatabase)
  const total = (row?.value ?? 0) + (includeCurrent && row?.hasCurrent !== true ? 1 : 0)
  const threshold =
    window === null
      ? (existing.ignoreState?.usersSeen ?? 0) + existing.ignoreUserCount
      : existing.ignoreUserCount
  return total >= threshold
})

export const ignoreExpiredOnEvent = Effect.fnUntraced(function* (
  context: IgnoreEventContext,
  nextCount: number,
) {
  const { existing, nowSeconds } = context
  if (existing.status !== "ignored") return false
  const hasCondition =
    existing.ignoreUntil !== null ||
    existing.ignoreCount !== null ||
    existing.ignoreUserCount !== null
  if (!hasCondition) return false
  if (existing.ignoreUntil !== null && existing.ignoreUntil.getTime() <= nowSeconds * 1000) {
    return true
  }
  if (yield* countConditionExpiredOnEvent(context, nextCount)) return true
  return yield* userConditionExpiredOnEvent(context)
})

export const ignorePatch = Effect.fnUntraced(function* (
  db: Queryable,
  events: EventTable,
  projectId: ProjectId,
  issueId: string,
  issueCategory: IssueCategory,
  previousCount: number,
  input: IssueIgnoreInput,
) {
  if (Option.isSome(input.window) && Option.isNone(input.count)) {
    return yield* new InvalidError({ reason: "忽略时间窗口必须配合忽略次数" })
  }
  if (Option.isSome(input.userWindow) && Option.isNone(input.userCount)) {
    return yield* new InvalidError({ reason: "忽略用户窗口必须配合忽略用户数" })
  }
  const duration = Option.getOrNull(input.duration)
  if (duration !== null && duration <= 0) {
    return yield* new InvalidError({ reason: "忽略时长必须大于 0" })
  }
  for (const value of [
    Option.getOrNull(input.count),
    Option.getOrNull(input.window),
    Option.getOrNull(input.userCount),
    Option.getOrNull(input.userWindow),
  ]) {
    if (value !== null && value <= 0) {
      return yield* new InvalidError({ reason: "忽略条件必须大于 0" })
    }
  }
  const hasCondition =
    Option.isSome(input.duration) || Option.isSome(input.count) || Option.isSome(input.userCount)
  if (!hasCondition) return clearedIgnore
  const nowSeconds = yield* nowEpochSeconds
  const until = duration === null ? null : toDate(nowSeconds + duration * 60)
  const state: { -readonly [K in keyof IssueIgnoreState]: IssueIgnoreState[K] } = {}
  if (Option.isSome(input.count) && Option.isNone(input.window)) {
    state.timesSeen = previousCount
  }
  if (Option.isSome(input.userCount) && Option.isNone(input.userWindow)) {
    const source = issueCategory === "performance" ? issueOccurrences : events
    const [row] = yield* db
      .select({ value: countDistinct(source.userKey) })
      .from(source)
      .where(and(eq(source.projectId, projectId), eq(source.issueId, issueId)))
      .pipe(atDatabase)
    state.usersSeen = row?.value ?? 0
  }
  return {
    ignoreUntil: until,
    ignoreCount: Option.getOrNull(input.count),
    ignoreWindow: Option.getOrNull(input.window),
    ignoreUserCount: Option.getOrNull(input.userCount),
    ignoreUserWindow: Option.getOrNull(input.userWindow),
    ignoreState: state.timesSeen === undefined && state.usersSeen === undefined ? null : state,
  }
})

export const expireSnoozes = Effect.fn("IssueStore.expireSnoozes")(function* (now: number) {
  const db = yield* TxDb
  const due = yield* db
    .select({ id: issues.id, projectId: issues.projectId })
    .from(issues)
    .where(
      and(
        eq(issues.status, "ignored"),
        isNotNull(issues.ignoreUntil),
        lte(issues.ignoreUntil, toDate(now)),
      ),
    )
    .orderBy(asc(issues.ignoreUntil), asc(issues.id))
    .limit(500)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)
  if (due.length === 0) return 0
  yield* Effect.forEach(
    due,
    (item) =>
      Effect.gen(function* () {
        const projectId = yield* decodeProjectId(item.projectId)
        const issueId = yield* decodeIssueId(item.id)
        const target = issueTarget(projectId, issueId)
        yield* db
          .update(issues)
          .set({ status: "unresolved", ...clearedIgnore })
          .where(target)
          .pipe(atDatabase)
        yield* recordAction(db, {
          projectId,
          actorId: Option.none(),
          source: "system",
          idempotencyKey: Option.none(),
          action: {
            type: "status_changed",
            issueId,
            previousStatus: "ignored",
            status: "unresolved",
          },
        })
      }),
    { concurrency: 1, discard: true },
  )
  return due.length
})
