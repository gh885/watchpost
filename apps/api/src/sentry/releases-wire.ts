import { InvalidError } from "@watchpost/failure"
import {
  CommitFileChangeTypeSchema,
  ReleaseStatusSchema,
  ReleaseVersionSchema,
  type ReleaseCommit,
  type ReleaseCommitInput,
  type ReleaseDeploy,
} from "@watchpost/releases"
import type { OrganizationRelease } from "@watchpost/releases/service"
import { DateTime, Effect, Option, Schema } from "effect"

export const nonEmpty = (value: string | null | undefined) =>
  Option.filter(Option.fromNullishOr(value), (text) => text !== "")

const seconds = (value: DateTime.DateTime) => DateTime.toEpochMillis(value) / 1000

export const optSeconds = (value: DateTime.DateTime | null | undefined) =>
  Option.map(Option.fromNullishOr(value), seconds)

const iso = (value: number) => DateTime.formatIso(DateTime.fromEpochSeconds(value))
const isoOption = (value: Option.Option<number>) => Option.getOrNull(Option.map(value, iso))

const nullable = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema))
const maxText = (max: number) => Schema.String.check(Schema.isMaxLength(max))
const boundedText = (max: number) =>
  Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max))

const CommitPayloadSchema = Schema.Struct({
  id: boundedText(64),
  repository: nullable(maxText(200)),
  message: nullable(Schema.String),
  author_name: nullable(maxText(128)),
  author_email: nullable(maxText(200)),
  timestamp: nullable(Schema.DateTimeUtcFromString),
  patch_set: nullable(
    Schema.Array(Schema.Struct({ path: boundedText(510), type: CommitFileChangeTypeSchema })),
  ),
})

const ReleaseFields = {
  projects: nullable(Schema.Array(Schema.String)),
  url: nullable(maxText(200)),
  dateReleased: nullable(Schema.DateTimeUtcFromString),
  status: nullable(ReleaseStatusSchema),
  commits: nullable(Schema.Array(CommitPayloadSchema)),
  refs: nullable(
    Schema.Array(
      Schema.Struct({
        repository: boundedText(200),
        commit: boundedText(64),
        previousCommit: nullable(Schema.String),
      }),
    ),
  ),
  headCommits: nullable(
    Schema.Array(
      Schema.Struct({
        currentId: boundedText(64),
        repository: boundedText(200),
        previousId: nullable(Schema.String),
      }),
    ),
  ),
}

export const CreateReleaseBodySchema = Schema.Struct({
  version: ReleaseVersionSchema,
  ...ReleaseFields,
})

export const UpdateReleaseBodySchema = Schema.Struct(ReleaseFields)

export const DeployBodySchema = Schema.Struct({
  environment: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(64),
    Schema.isPattern(/^[^\n\r\f/]*$/u),
  ),
  name: nullable(maxText(64)),
  url: nullable(maxText(200)),
  dateStarted: nullable(Schema.DateTimeUtcFromString),
  dateFinished: nullable(Schema.DateTimeUtcFromString),
  projects: nullable(Schema.Array(Schema.String)),
})

export const CommitJsonSchema = Schema.Struct({
  id: Schema.String,
  message: Schema.NullOr(Schema.String),
  dateCreated: Schema.NullOr(Schema.String),
  pullRequest: Schema.Null,
  suspectCommitType: Schema.String,
  repository: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    url: Schema.Null,
    provider: Schema.Struct({ id: Schema.String, name: Schema.String }),
  }),
  author: Schema.Struct({
    name: Schema.NullOr(Schema.String),
    email: Schema.NullOr(Schema.String),
  }),
})
export type CommitJson = typeof CommitJsonSchema.Type

export const ReleaseJsonSchema = Schema.Struct({
  id: Schema.String,
  version: Schema.String,
  shortVersion: Schema.String,
  dateCreated: Schema.String,
  dateReleased: Schema.NullOr(Schema.String),
  firstEvent: Schema.Null,
  lastEvent: Schema.NullOr(Schema.String),
  lastCommit: Schema.NullOr(CommitJsonSchema),
  newGroups: Schema.Int,
  projects: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      slug: Schema.String,
      name: Schema.String,
      platform: Schema.Null,
    }),
  ),
  commitCount: Schema.Int,
  deployCount: Schema.Int,
  status: ReleaseStatusSchema,
  url: Schema.NullOr(Schema.String),
  ref: Schema.Null,
  versionInfo: Schema.Struct({}),
})
export type ReleaseJson = typeof ReleaseJsonSchema.Type

export const DeployJsonSchema = Schema.Struct({
  id: Schema.String,
  environment: Schema.String,
  name: Schema.NullOr(Schema.String),
  url: Schema.NullOr(Schema.String),
  dateStarted: Schema.NullOr(Schema.String),
  dateFinished: Schema.String,
})
export type DeployJson = typeof DeployJsonSchema.Type

export const releaseChanges = (body: typeof UpdateReleaseBodySchema.Type) => ({
  url: nonEmpty(body.url),
  releasedAt: optSeconds(body.dateReleased),
  status: Option.fromNullishOr(body.status),
})

export const commitInputOf = (commit: typeof CommitPayloadSchema.Type): ReleaseCommitInput => ({
  id: commit.id,
  repository: commit.repository ?? "",
  message: Option.fromNullishOr(commit.message),
  authorName: Option.fromNullishOr(commit.author_name),
  authorEmail: Option.fromNullishOr(commit.author_email),
  committedAt: optSeconds(commit.timestamp),
  patchSet: (commit.patch_set ?? []).map((file) => ({ path: file.path, type: file.type })),
})

export const commitJson = (commit: ReleaseCommit): CommitJson => ({
  id: commit.id,
  message: Option.getOrNull(commit.message),
  dateCreated: isoOption(commit.committed_at),
  pullRequest: null,
  suspectCommitType: "",
  repository: {
    id: commit.repository,
    name: commit.repository,
    url: null,
    provider: { id: "git", name: "git" },
  },
  author: {
    name: Option.getOrNull(commit.author_name),
    email: Option.getOrNull(commit.author_email),
  },
})

export const releaseJson = (release: OrganizationRelease): ReleaseJson => ({
  id: release.id,
  version: release.version,
  shortVersion: release.version,
  dateCreated: iso(release.createdAt),
  dateReleased: isoOption(release.releasedAt),
  firstEvent: null,
  lastEvent: isoOption(release.lastEvent),
  lastCommit: Option.getOrNull(Option.map(release.lastCommit, commitJson)),
  newGroups: release.projects.reduce((total, project) => total + project.newGroups, 0),
  projects: release.projects.map(({ projectId, slug }) => ({
    id: projectId,
    slug,
    name: slug,
    platform: null,
  })),
  commitCount: release.commitCount,
  deployCount: release.deployCount,
  status: release.status,
  url: Option.getOrNull(release.url),
  ref: null,
  versionInfo: {},
})

export const deployJson = (deploy: ReleaseDeploy): DeployJson => ({
  id: deploy.id,
  environment: deploy.environment,
  name: Option.getOrNull(deploy.name),
  url: Option.getOrNull(deploy.url),
  dateStarted: isoOption(deploy.date_started),
  dateFinished: iso(deploy.date_finished),
})

export const rejectRefs = (body: typeof UpdateReleaseBodySchema.Type) =>
  (body.refs?.length ?? 0) > 0 || (body.headCommits?.length ?? 0) > 0
    ? Effect.fail(
        new InvalidError({
          reason: "未接入代码仓库，无法按 ref 拉取提交；请使用 local 或 auto 在本地提交",
        }),
      )
    : Effect.void
