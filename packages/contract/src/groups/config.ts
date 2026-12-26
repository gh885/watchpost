import { TimestampSchema } from "@watchpost/events/interfaces"
import { SocialProviderSchema } from "@watchpost/identity"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

const ConfigResponseSchema = Schema.Struct({
  socialProviders: Schema.Array(SocialProviderSchema),
  eventRetentionStart: TimestampSchema,
}).annotate({
  identifier: "ConfigResponse",
  title: "公共配置",
  description: "控制台启动所需的公共配置",
})

export const configGroup = HttpApiGroup.make("config")
  .add(
    HttpApiEndpoint.get("getConfig", "/api/config", {
      success: ConfigResponseSchema,
    }).annotate(OpenApi.Summary, "获取公共配置"),
  )
  .annotate(OpenApi.Title, "配置")
  .annotate(OpenApi.Description, "无需项目上下文的公共配置")
