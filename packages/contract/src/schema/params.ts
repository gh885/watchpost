import { AlertRuleIdSchema } from "@watchpost/alerts"
import { EventIdSchema } from "@watchpost/events/interfaces"
import { AttachmentIdSchema, FeedbackIdSchema } from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { CronMonitorIdSchema, UptimeMonitorIdSchema } from "@watchpost/monitors"
import { ProjectIdSchema, PublicKeySchema } from "@watchpost/projects"
import { Schema } from "effect"

export const UuidSchema = Schema.String.check(Schema.isUUID())

export const projectParams = <const Fields extends Schema.Struct.Fields>(extra: Fields) =>
  Schema.Struct({ projectId: ProjectIdSchema, ...extra })

export const ProjectParamsSchema = Schema.Struct({ projectId: ProjectIdSchema })
export const EventParamsSchema = projectParams({ eventId: EventIdSchema })
export const EventAttachmentParamsSchema = projectParams({
  eventId: EventIdSchema,
  attachmentId: AttachmentIdSchema,
})
export const FeedbackParamsSchema = projectParams({ feedbackId: FeedbackIdSchema })
export const IssueParamsSchema = projectParams({ issueId: IssueIdSchema })
export const SavedViewParamsSchema = projectParams({ viewId: UuidSchema })
export const AlertRuleParamsSchema = projectParams({ ruleId: AlertRuleIdSchema })
export const CronMonitorParamsSchema = projectParams({ monitorId: CronMonitorIdSchema })
export const CronMonitorEnvParamsSchema = projectParams({
  monitorId: CronMonitorIdSchema,
  environment: Schema.NonEmptyString,
})
export const UptimeMonitorParamsSchema = projectParams({ monitorId: UptimeMonitorIdSchema })
export const ProjectKeyParamsSchema = projectParams({ publicKey: PublicKeySchema })
export const ReleaseParamsSchema = projectParams({ version: Schema.NonEmptyString })
export const ArtifactBundleParamsSchema = projectParams({ bundleId: UuidSchema })
