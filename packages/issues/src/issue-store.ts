import type { Cursor, EventId, IssueId, Location, Page, ProjectId } from "@watchpost/interfaces"
import {
  EventTypeSchema,
  FAILURE_FIELDS,
  type FailureCode,
  IssueIdSchema,
  LevelSchema,
  LocationSchema,
  ProjectIdSchema,
} from "@watchpost/interfaces"
import type { Db } from "@watchpost/postgres"
import { Context, type Effect, Schema } from "effect"

export const ISSUE_STATUS_VALUES = ["unresolved", "resolved", "ignored"] as const

export const IssueStatusSchema = Schema.Literals(ISSUE_STATUS_VALUES)

export type IssueStatus = typeof IssueStatusSchema.Type

export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: EventTypeSchema,
  title: Schema.String,
  location: Schema.optional(LocationSchema),
  level: Schema.optional(LevelSchema),
  status: IssueStatusSchema,
  count: Schema.Int,
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})

export type Issue = typeof IssueSchema.Type

const ISSUE_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
  "NotFound",
] as const satisfies ReadonlyArray<FailureCode>

const IssueFailureCodeSchema = Schema.Literals(ISSUE_FAILURE_CODES)

export class IssueError extends Schema.TaggedError<IssueError, { readonly brand: unique symbol }>()(
  "IssueError",
  {
    ...FAILURE_FIELDS,
    code: IssueFailureCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export type RecordInput = {
  readonly projectId: ProjectId
  readonly type: typeof EventTypeSchema.Type
  readonly hash: string
  readonly strategy: string
  readonly eventId: EventId
  readonly title: string
  readonly location: Location | undefined
  readonly level: typeof LevelSchema.Type | undefined
  readonly timestamp: number
}

export type ListOptions = {
  readonly status?: IssueStatus | undefined
  readonly search?: string | undefined
  readonly level?: typeof LevelSchema.Type | undefined
  readonly start?: number | undefined
  readonly limit: number
  readonly cursor?: Cursor | undefined
}

/** @effect-expect-leaking Db */
export class IssueStore extends Context.Service<
  IssueStore,
  {
    readonly record: (
      input: RecordInput,
    ) => Effect.Effect<{ readonly issueId: IssueId; readonly isNew: boolean }, IssueError, Db>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<Issue>, IssueError, Db>
    readonly get: (projectId: ProjectId, issueId: IssueId) => Effect.Effect<Issue, IssueError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      issueId: IssueId,
      status: IssueStatus,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, Db>
  }
>()("watchpost/issues/IssueStore") {}
