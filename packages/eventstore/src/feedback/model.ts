import {
  EnvironmentNameSchema,
  EventIdSchema,
  MAX_EMAIL_LENGTH,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  MAX_FEEDBACK_NAME_LENGTH,
  MAX_FEEDBACK_URL_LENGTH,
} from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { EventAttachmentSchema } from "../attachments/model.ts"

const optString = Schema.OptionFromNullOr(Schema.String)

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

const feedbackRecordFields = {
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
}

export const UserFeedbackRecordSchema = Schema.Struct(feedbackRecordFields)
export type UserFeedbackRecord = typeof UserFeedbackRecordSchema.Type

export const UserFeedbackSchema = Schema.Struct({
  ...feedbackRecordFields,
  attachments: Schema.Array(EventAttachmentSchema),
})
export type UserFeedback = typeof UserFeedbackSchema.Type

export const CreateUserFeedbackInputSchema = Schema.Struct({
  event_id: Schema.optionalKey(EventIdSchema),
  name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MAX_FEEDBACK_NAME_LENGTH))),
  email: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MAX_EMAIL_LENGTH))),
  message: Schema.String.check(
    Schema.isTrimmed(),
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_FEEDBACK_MESSAGE_LENGTH),
  ),
  url: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(MAX_FEEDBACK_URL_LENGTH))),
  environment: Schema.optionalKey(EnvironmentNameSchema),
})
export type CreateUserFeedbackInput = typeof CreateUserFeedbackInputSchema.Type
