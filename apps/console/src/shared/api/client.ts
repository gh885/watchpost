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

export type ApiClient = typeof client

export type {
  EventSummary,
  Issue,
  IssuePriority,
  IssueStatus,
  IssueTrendRange,
  ProjectListItem,
  SavedIssueView,
  StoredEvent,
  TraceError,
  TraceSpan,
} from "@watchpost/contract"

export function callApi<A, E>(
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
