import { api } from "@watchpost/contract"
import { Context, Effect, Layer, ManagedRuntime } from "effect"
import { FetchHttpClient } from "effect/http"
import { HttpApiClient } from "effect/http-api"

import { API_BASE_URL } from "#/shared/config.ts"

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

const apiRuntime = ManagedRuntime.make(ApiClient.layer)

export const runApi = <A, E>(
  call: (client: HttpApiClient.ForApi<typeof api>) => Effect.Effect<A, E>,
  signal?: AbortSignal,
): Promise<A> =>
  apiRuntime.runPromise(
    Effect.flatMap(ApiClient, call),
    signal === undefined ? undefined : { signal },
  )
