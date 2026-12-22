import { EventIdSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { EventAttachmentSchema } from "../attachments/model.ts"

const optString = Schema.OptionFromNullOr(Schema.String)

export const FEEDBACK_MESSAGE_MAX_LENGTH = 4096
export const FEEDBACK_NAME_MAX_LENGTH = 128
export const FEEDBACK_EMAIL_MAX_LENGTH = 254
export const FEEDBACK_URL_MAX_LENGTH = 2048

export const FeedbackIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("FeedbackId"),
)
export type FeedbackId = typeof FeedbackIdSchema.Type

export const FEEDBACK_SOURCE_VALUES = ["feedback", "user_report", "api"] as const
export const FeedbackSourceSchema = Schema.Literals(FEEDBACK_SOURCE_VALUES)
export type FeedbackSource = typeof FeedbackSourceSchema.Type

export const FEEDBACK_STATUS_VALUES = ["unresolved", "resolved"] as const
export const FeedbackStatusSchema = Schema.Literals(FEEDBACK_STATUS_VALUES)
export type FeedbackStatus = typeof FeedbackStatusSchema.Type

export const UserFeedbackSchema = Schema.Struct({
  id: FeedbackIdSchema,
  project_id: ProjectIdSchema,
  event_id: EventIdSchema,
  associated_event_id: Schema.OptionFromNullOr(EventIdSchema),
  issue_id: Schema.OptionFromNullOr(IssueIdSchema),
  source: FeedbackSourceSchema,
  name: optString,
  email: optString,
  message: Schema.String,
  url: optString,
  environment: optString,
  release: optString,
  status: FeedbackStatusSchema,
  timestamp: Schema.Finite,
  received_at: Schema.Finite,
  attachments: Schema.Array(EventAttachmentSchema),
})
export type UserFeedback = typeof UserFeedbackSchema.Type

export const CreateUserFeedbackInputSchema = Schema.Struct({
  event_id: Schema.optionalKey(EventIdSchema),
  name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(FEEDBACK_NAME_MAX_LENGTH))),
  email: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(FEEDBACK_EMAIL_MAX_LENGTH))),
  message: Schema.String.check(
    Schema.isTrimmed(),
    Schema.isMinLength(1),
    Schema.isMaxLength(FEEDBACK_MESSAGE_MAX_LENGTH),
  ),
  url: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(FEEDBACK_URL_MAX_LENGTH))),
  environment: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(64))),
})
export type CreateUserFeedbackInput = typeof CreateUserFeedbackInputSchema.Type
