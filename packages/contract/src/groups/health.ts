import { UnavailableError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

const HealthStatusSchema = Schema.Struct({ ok: Schema.Boolean }).annotate({
  identifier: "HealthStatus",
  title: "健康状态",
  description: "服务健康检查结果",
})

export const healthGroup = HttpApiGroup.make("health")
  .add(
    HttpApiEndpoint.get("health", "/health", {
      success: HealthStatusSchema,
    }).annotate(OpenApi.Summary, "服务存活检查"),
  )
  .add(
    HttpApiEndpoint.get("ready", "/ready", {
      success: HealthStatusSchema,
      error: [UnavailableError],
    }).annotate(OpenApi.Summary, "服务就绪检查"),
  )
  .annotate(OpenApi.Title, "健康检查")
  .annotate(OpenApi.Description, "服务存活与依赖就绪检查")
