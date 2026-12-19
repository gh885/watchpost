import { queryOptions, useSuspenseQuery } from "@tanstack/react-query"
import type { CreateTokenArgs } from "@watchpost/contract"
import { Effect } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

export const tokenQueries = {
  all: ["tokens"] as const,
  list: () =>
    queryOptions({
      queryKey: [...tokenQueries.all, "list"] as const,
      queryFn: ({ signal }) =>
        apiRuntime.runPromise(
          Effect.flatMap(ApiClient, (api) => api.tokens.listTokens()),
          { signal },
        ),
    }),
}

export const useTokens = () => useSuspenseQuery(tokenQueries.list())

export const useCreateToken = () =>
  useInvalidatingMutation(
    (payload: {
      readonly name?: string
      readonly scopes: CreateTokenArgs["payload"]["scopes"]
      readonly projectIds: readonly string[]
      readonly expiresInDays?: number
    }) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.tokens.createToken({
            payload: {
              ...(payload.name === undefined ? {} : { name: payload.name }),
              scopes: payload.scopes,
              ...(payload.projectIds.length === 0
                ? {}
                : { projectIds: payload.projectIds.map((id) => decodeProjectId(id)) }),
              ...(payload.expiresInDays === undefined
                ? {}
                : { expiresInDays: payload.expiresInDays }),
            },
          }),
        ),
      ),
    () => [tokenQueries.all],
  )

export const useRevokeToken = () =>
  useInvalidatingMutation(
    (tokenId: string) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) => api.tokens.revokeToken({ params: { tokenId } })),
      ),
    () => [tokenQueries.all],
  )
