import { api } from "@watchpost/contract"
import { Effect } from "effect"
import { FetchHttpClient } from "effect/http"
import { HttpApiClient } from "effect/http-api"
import { API_BASE_URL } from "#/shared/lib/env.ts"

const client = Effect.runSync(
  HttpApiClient.make(api, {
    baseUrl: API_BASE_URL,
  }).pipe(Effect.provide(FetchHttpClient.layer)),
)

type ApiClient = typeof client
export type Issue = Effect.Success<ReturnType<typeof client.issues.getIssue<"decoded-only">>>
export type IssueStatus = Issue["status"]
export type EventSummary = Effect.Success<
  ReturnType<typeof client.events.listEvents<"decoded-only">>
>["events"][number]
export type StoredEvent = Effect.Success<ReturnType<typeof client.events.getEvent<"decoded-only">>>
export type Project = Effect.Success<
  ReturnType<typeof client.projects.listProjects<"decoded-only">>
>["projects"][number]
export type SavedIssueView = Effect.Success<
  ReturnType<typeof client.issues.listSavedViews<"decoded-only">>
>["views"][number]

export function request<A, E>(
  operation: (api: ApiClient) => Effect.Effect<A, E>,
  signal?: AbortSignal,
): Promise<A> {
  return Effect.runPromise(
    operation(client).pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { credentials: "include" }),
    ),
    { signal },
  )
}
