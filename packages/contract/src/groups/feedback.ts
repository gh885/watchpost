import { EventIdSchema } from "@watchpost/events/interfaces"
import {
  CreateUserFeedbackInputSchema,
  FeedbackStatusSchema,
  UserFeedbackSchema,
} from "@watchpost/eventstore"
import { IssueIdSchema } from "@watchpost/issues"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, endpointAnnotations } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import { DeletedSchema, pageQueryFields, paginated } from "../schema/pagination.ts"
import { FeedbackParamsSchema, ProjectParamsSchema } from "../schema/params.ts"

const listFeedbackQuery = Schema.Struct({
  status: Schema.optionalKey(FeedbackStatusSchema),
  ...eventFilterFields,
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
    }).annotateMerge(endpointAnnotations("event:read", "列出用户反馈")),
    HttpApiEndpoint.post("createFeedback", "/", {
      params: ProjectParamsSchema,
      payload: CreateUserFeedbackInputSchema,
      success: UserFeedbackSchema,
    }).annotateMerge(endpointAnnotations("event:write", "创建用户反馈")),
    HttpApiEndpoint.patch("updateFeedbackStatus", "/:feedbackId", {
      params: FeedbackParamsSchema,
      payload: Schema.Struct({ status: FeedbackStatusSchema }),
      success: UserFeedbackSchema,
    }).annotateMerge(endpointAnnotations("event:write", "更新反馈状态")),
    HttpApiEndpoint.delete("deleteFeedback", "/:feedbackId", {
      params: FeedbackParamsSchema,
      success: DeletedSchema,
    }).annotateMerge(endpointAnnotations("event:write", "删除用户反馈")),
  )
  .prefix("/api/:projectId/feedback")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "用户反馈")
  .annotate(OpenApi.Description, "用户反馈的查询、创建与状态管理")
