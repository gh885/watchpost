import { AlertRuleIdSchema } from "@watchpost/alerts/model"
import { PublicKeySchema } from "@watchpost/projects/key"
import { Schema } from "effect"

import { EventIdSchema, IssueIdSchema, ProjectIdSchema } from "./vocabulary.ts"

export const ProjectParamsSchema = Schema.Struct({ projectId: ProjectIdSchema })

export const EventParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  eventId: EventIdSchema,
})

export const IssueParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
})

export const SavedViewParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  viewId: Schema.String.check(Schema.isUUID()),
})

export const AlertRuleParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  ruleId: AlertRuleIdSchema,
})

export const ProjectKeyParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  publicKey: PublicKeySchema,
})

export const ReleaseParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  version: Schema.NonEmptyString,
})

export const ArtifactBundleParamsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  bundleId: Schema.String.check(Schema.isUUID()),
})
