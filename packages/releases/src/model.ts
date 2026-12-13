import type { Cursor } from "@watchpost/wire"
import type { ProjectId } from "@watchpost/projects/model"
import { Schema, type Option } from "effect"

export const ReleaseIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ReleaseId"))

export type ReleaseId = typeof ReleaseIdSchema.Type

export const RELEASE_VERSION_MAX_LENGTH = 250

export const RELEASE_VERSION_INVALID_CHARS = ["\r", "\n", "\f", "\x0c", "\t", "/", "\\"]

export const RELEASE_VERSION_INVALID_NAMES = [".", "..", "latest"]

export const RELEASE_PAGE_DEFAULT = 25

const versionProblem = (value: string): string | undefined => {
  if (value.length > RELEASE_VERSION_MAX_LENGTH) return "版本过长"
  if (RELEASE_VERSION_INVALID_CHARS.some((character) => value.includes(character)))
    return "版本不能包含控制字符或斜杠"
  const trimmed = value.trim()
  if (trimmed === "") return "版本不能为空"
  if (RELEASE_VERSION_INVALID_NAMES.includes(trimmed.toLowerCase())) return "版本不能是保留名"
  return undefined
}

export const ReleaseVersionSchema = Schema.String.check(
  Schema.makeFilter((value: string) => versionProblem(value) ?? true),
)

export type ReleaseVersion = typeof ReleaseVersionSchema.Type

export const ReleaseSummarySchema = Schema.Struct({
  version: ReleaseVersionSchema,
  created_at: Schema.Finite,
  released_at: Schema.OptionFromNullOr(Schema.Finite),
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
  new_groups: Schema.Int,
})

export type ReleaseSummary = typeof ReleaseSummarySchema.Type

export const IssueReleaseSchema = Schema.Struct({
  version: ReleaseVersionSchema,
  environment: Schema.String,
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})

export type IssueRelease = typeof IssueReleaseSchema.Type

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
