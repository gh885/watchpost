import { api } from "@watchpost/contract"
import { Context, Layer, ManagedRuntime } from "effect"
import { FetchHttpClient } from "effect/http"
import { HttpApiClient } from "effect/http-api"

import { API_BASE_URL } from "#/shared/lib/env.ts"

const FetchWithCredentials = FetchHttpClient.layer.pipe(
  Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
)

export class ApiClient extends Context.Service<ApiClient, HttpApiClient.ForApi<typeof api>>()(
  "watchpost/console/ApiClient",
) {
  static readonly layer = Layer.effect(
    ApiClient,
    HttpApiClient.make(api, { baseUrl: API_BASE_URL }),
  ).pipe(Layer.provide(FetchWithCredentials))
}

export const apiRuntime = ManagedRuntime.make(ApiClient.layer)
