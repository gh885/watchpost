import { EventIdSchema } from "@watchpost/events/interfaces"
import {
  CreateUserFeedbackInputSchema,
  FeedbackStatusSchema,
  UserFeedbackSchema,
} from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import { DeletedSchema, pageQueryFields, paginated } from "../schema/pagination.ts"
import { FeedbackParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const listFeedbackQuery = Schema.Struct({
  status: Schema.optionalKey(FeedbackStatusSchema),
  environment: eventFilterFields.environment,
  start: eventFilterFields.start,
  end: eventFilterFields.end,
  issueId: Schema.optionalKey(IssueIdSchema),
  eventId: Schema.optionalKey(EventIdSchema),
  query: Schema.optionalKey(Schema.String),
  ...pageQueryFields,
}).check(validEventRange)

export const feedbackGroup = HttpApiGroup.make("feedback")
  .add(
    HttpApiEndpoint.get("listFeedback", "/", {
      params: ProjectParamsSchema,
      query: listFeedbackQuery,
      success: paginated("feedback", UserFeedbackSchema),
    }),
    HttpApiEndpoint.post("createFeedback", "/", {
      params: ProjectParamsSchema,
      payload: CreateUserFeedbackInputSchema,
      success: UserFeedbackSchema,
    }),
    HttpApiEndpoint.patch("updateFeedbackStatus", "/:feedbackId", {
      params: FeedbackParamsSchema,
      payload: Schema.Struct({ status: FeedbackStatusSchema }),
      success: UserFeedbackSchema,
    }),
    HttpApiEndpoint.delete("deleteFeedback", "/:feedbackId", {
      params: FeedbackParamsSchema,
      success: DeletedSchema,
    }),
  )
  .prefix("/api/:projectId/feedback")
  .middleware(Authorization)
