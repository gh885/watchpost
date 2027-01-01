import { AssembleStateSchema, ChecksumSchema, ChunkOptionsSchema } from "@watchpost/artifacts"
import { Schema } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
} from "effect/http-api"

import { SENTRY_CLI_ERRORS, SentryAuthorization } from "../auth/authorization.ts"
import {
  CommitJsonSchema,
  CreateReleaseBodySchema,
  DeployBodySchema,
  DeployJsonSchema,
  ReleaseJsonSchema,
  UpdateReleaseBodySchema,
} from "./releases-wire.ts"

const OrganizationParamsSchema = Schema.Struct({ organizationReference: Schema.String })
const ReleaseParamsSchema = Schema.Struct({
  ...OrganizationParamsSchema.fields,
  version: Schema.String,
})

const AssembleBodySchema = Schema.Struct({
  checksum: ChecksumSchema,
  chunks: Schema.Array(ChecksumSchema).check(Schema.isMaxLength(200)),
  projects: Schema.Array(Schema.String).check(Schema.isBetweenLength(1, 50)),
  version: Schema.optionalKey(Schema.String),
  dist: Schema.optionalKey(Schema.String),
})

const AssembleResponseSchema = Schema.Struct({
  state: AssembleStateSchema,
  missingChunks: Schema.Array(ChecksumSchema),
  detail: Schema.Null,
})

const OrganizationInfoSchema = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  status: Schema.Struct({ id: Schema.Literal("active") }),
})

const artifactsCliGroup = HttpApiGroup.make("sentryArtifacts")
  .add(
    HttpApiEndpoint.get("getChunkOptions", "/chunk-upload/", {
      params: OrganizationParamsSchema,
      success: ChunkOptionsSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.post("uploadChunks", "/chunk-upload/", {
      params: OrganizationParamsSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.post("assembleArtifactBundle", "/artifactbundle/assemble/", {
      params: OrganizationParamsSchema,
      payload: AssembleBodySchema,
      success: AssembleResponseSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.get("getOrganizationInfo", "/", {
      params: OrganizationParamsSchema,
      success: OrganizationInfoSchema,
      error: SENTRY_CLI_ERRORS,
    }),
  )
  .prefix("/api/0/organizations/:organizationReference")

const releasesCliGroup = HttpApiGroup.make("sentryReleases")
  .add(
    HttpApiEndpoint.get("listRepositories", "/repos/", {
      params: OrganizationParamsSchema,
      success: Schema.Array(Schema.Unknown),
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.post("createOrganizationRelease", "/releases/", {
      params: OrganizationParamsSchema,
      payload: CreateReleaseBodySchema,
      success: ReleaseJsonSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.get("getOrganizationRelease", "/releases/:version/", {
      params: ReleaseParamsSchema,
      success: ReleaseJsonSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.put("updateOrganizationRelease", "/releases/:version/", {
      params: ReleaseParamsSchema,
      payload: UpdateReleaseBodySchema,
      success: ReleaseJsonSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.delete("deleteOrganizationRelease", "/releases/:version/", {
      params: ReleaseParamsSchema,
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.get("listOrganizationReleaseCommits", "/releases/:version/commits/", {
      params: ReleaseParamsSchema,
      success: Schema.Array(CommitJsonSchema),
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.get("getPreviousRelease", "/releases/:version/previous-with-commits/", {
      params: ReleaseParamsSchema,
      success: Schema.Union([ReleaseJsonSchema, Schema.Struct({})]),
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.post("createReleaseDeploy", "/releases/:version/deploys/", {
      params: ReleaseParamsSchema,
      payload: DeployBodySchema,
      success: DeployJsonSchema.pipe(HttpApiSchema.status(201)),
      error: SENTRY_CLI_ERRORS,
    }),
    HttpApiEndpoint.get("listReleaseDeploys", "/releases/:version/deploys/", {
      params: ReleaseParamsSchema,
      success: Schema.Array(DeployJsonSchema),
      error: SENTRY_CLI_ERRORS,
    }),
  )
  .prefix("/api/0/organizations/:organizationReference")

export const sentryApi = HttpApi.make("sentry")
  .add(artifactsCliGroup)
  .add(releasesCliGroup)
  .middleware(SentryAuthorization)
  .middleware(HttpApiMiddleware.ProblemDetails)
