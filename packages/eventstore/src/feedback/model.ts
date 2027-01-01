import {
  MAX_FEEDBACK_MESSAGE_LENGTH,
  MAX_FEEDBACK_NAME_LENGTH,
  MAX_FEEDBACK_URL_LENGTH,
} from "@watchpost/envelope"
import {
  EnvironmentNameSchema,
  EventIdSchema,
  MAX_EMAIL_LENGTH,
  TimestampSchema,
} from "@watchpost/events"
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
  timestamp: TimestampSchema,
  received_at: TimestampSchema,
}

export const UserFeedbackRecordSchema = Schema.Struct(feedbackRecordFields).annotate({
  identifier: "UserFeedbackRecord",
  title: "用户反馈记录",
  description: "不含附件的用户反馈存储记录",
})

export const UserFeedbackSchema = Schema.Struct({
  ...feedbackRecordFields,
  attachments: Schema.Array(EventAttachmentSchema),
}).annotate({ identifier: "UserFeedback", title: "用户反馈", description: "用户反馈及其附件" })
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
}).annotate({
  identifier: "CreateUserFeedbackInput",
  title: "创建用户反馈",
  description: "用户反馈创建载荷",
})
export type CreateUserFeedbackInput = typeof CreateUserFeedbackInputSchema.Type
