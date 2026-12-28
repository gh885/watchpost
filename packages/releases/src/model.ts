import { TimestampSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import type { Cursor } from "@watchpost/wire"
import { type Option, Schema } from "effect"

export const ReleaseIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ReleaseId"))
export type ReleaseId = typeof ReleaseIdSchema.Type

export const RELEASE_VERSION_MAX_LENGTH = 250
export const RELEASE_VERSION_INVALID_CHARS = ["\r", "\n", "\f", "\t", "/", "\\"]
export const RELEASE_VERSION_INVALID_NAMES = [".", "..", "latest"]
export const RELEASE_PAGE_DEFAULT = 25

const versionProblem = (value: string): string | undefined => {
  if (value.length > RELEASE_VERSION_MAX_LENGTH) return "版本过长"
  if (RELEASE_VERSION_INVALID_CHARS.some((character) => value.includes(character))) {
    return "版本不能包含控制字符或斜杠"
  }
  const trimmed = value.trim()
  if (trimmed === "") return "版本不能为空"
  if (RELEASE_VERSION_INVALID_NAMES.includes(trimmed.toLowerCase())) return "版本不能是保留名"
  return undefined
}

export const ReleaseVersionSchema = Schema.String.check(
  Schema.makeFilter((value: string) => versionProblem(value) ?? true),
)
export type ReleaseVersion = typeof ReleaseVersionSchema.Type

export const RELEASE_STATUS_VALUES = ["open", "archived"] as const
export const ReleaseStatusSchema = Schema.Literals(RELEASE_STATUS_VALUES)
export type ReleaseStatus = typeof ReleaseStatusSchema.Type

export const COMMIT_FILE_CHANGE_TYPES = ["A", "D", "M"] as const
export const CommitFileChangeTypeSchema = Schema.Literals(COMMIT_FILE_CHANGE_TYPES)
export type CommitFileChangeType = typeof CommitFileChangeTypeSchema.Type

export const RELEASE_COMMIT_MAX_LENGTH = 64
export const RELEASE_COMMIT_LIMIT = 1000
export const RELEASE_COMMIT_IGNORE_MARKER = "#skipsentry"

export const ReleaseSummarySchema = Schema.Struct({
  version: ReleaseVersionSchema,
  created_at: TimestampSchema,
  released_at: Schema.OptionFromNullOr(TimestampSchema),
  url: Schema.OptionFromNullOr(Schema.String),
  status: ReleaseStatusSchema,
  first_seen: TimestampSchema,
  last_seen: TimestampSchema,
  new_groups: Schema.Int,
  commit_count: Schema.Int,
  deploy_count: Schema.Int,
}).annotate({
  identifier: "ReleaseSummary",
  title: "发布摘要",
  description: "版本发布及其统计摘要",
})
export type ReleaseSummary = typeof ReleaseSummarySchema.Type

export const ReleaseProjectSummarySchema = Schema.Struct({
  projectId: ProjectIdSchema,
  slug: Schema.String,
  newGroups: Schema.Int,
  firstSeen: TimestampSchema,
  lastSeen: TimestampSchema,
})
export type ReleaseProjectSummary = typeof ReleaseProjectSummarySchema.Type

export const IssueReleaseSchema = Schema.Struct({
  version: ReleaseVersionSchema,
  environment: Schema.String,
  first_seen: TimestampSchema,
  last_seen: TimestampSchema,
}).annotate({
  identifier: "IssueRelease",
  title: "问题关联发布",
  description: "问题首次与最近出现的发布版本",
})
export type IssueRelease = typeof IssueReleaseSchema.Type

export const ReleaseCommitSchema = Schema.Struct({
  id: Schema.String,
  repository: Schema.String,
  message: Schema.OptionFromNullOr(Schema.String),
  author_name: Schema.OptionFromNullOr(Schema.String),
  author_email: Schema.OptionFromNullOr(Schema.String),
  committed_at: Schema.OptionFromNullOr(TimestampSchema),
}).annotate({ identifier: "ReleaseCommit", title: "发布提交", description: "发布包含的代码提交" })
export type ReleaseCommit = typeof ReleaseCommitSchema.Type

export const ReleaseFileChangeSchema = Schema.Struct({
  filename: Schema.String,
  type: CommitFileChangeTypeSchema,
  commit_id: Schema.String,
  commit_message: Schema.OptionFromNullOr(Schema.String),
  author_name: Schema.OptionFromNullOr(Schema.String),
  repository: Schema.String,
}).annotate({
  identifier: "ReleaseFileChange",
  title: "发布文件变更",
  description: "发布涉及的文件变更记录",
})
export type ReleaseFileChange = typeof ReleaseFileChangeSchema.Type

export const ReleaseDeploySchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  environment: Schema.String,
  name: Schema.OptionFromNullOr(Schema.String),
  url: Schema.OptionFromNullOr(Schema.String),
  date_started: Schema.OptionFromNullOr(TimestampSchema),
  date_finished: TimestampSchema,
}).annotate({ identifier: "ReleaseDeploy", title: "发布部署", description: "版本的一次部署记录" })
export type ReleaseDeploy = typeof ReleaseDeploySchema.Type

export type CommitPatchInput = {
  readonly path: string
  readonly type: CommitFileChangeType
}

export type ReleaseCommitInput = {
  readonly id: string
  readonly repository: string
  readonly message: Option.Option<string>
  readonly authorName: Option.Option<string>
  readonly authorEmail: Option.Option<string>
  readonly committedAt: Option.Option<number>
  readonly patchSet: readonly CommitPatchInput[]
}

export type ListReleasesRequest = {
  readonly projectId: ProjectId
  readonly query: Option.Option<string>
  readonly cursor: Option.Option<Cursor>
  readonly limit: number
}

export type ListedReleases = {
  readonly releases: readonly ReleaseSummary[]
  readonly nextCursor: Option.Option<Cursor>
}
