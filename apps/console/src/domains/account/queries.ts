import type { CreateTokenArgs, ProjectId } from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { apiQuery } from "#/shared/query/queries.ts"

export const tokenQueries = {
  all: ["tokens"] as const,
  list: () => apiQuery([...tokenQueries.all, "list"] as const, (api) => api.tokens.listTokens()),
}

export const useCreateToken = () =>
  useInvalidatingMutation(
    (payload: {
      readonly name?: string | undefined
      readonly scopes: CreateTokenArgs["payload"]["scopes"]
      readonly projectIds: readonly ProjectId[]
      readonly expiresInDays?: number | undefined
    }) =>
      runApi((api) =>
        api.tokens.createToken({
          payload: compact({
            name: payload.name,
            scopes: payload.scopes,
            projectIds: payload.projectIds.length === 0 ? undefined : [...payload.projectIds],
            expiresInDays: payload.expiresInDays,
          }),
        }),
      ),
    () => [tokenQueries.all],
  )

export const useRevokeToken = () =>
  useInvalidatingMutation(
    (tokenId: string) => runApi((api) => api.tokens.revokeToken({ params: { tokenId } })),
    () => [tokenQueries.all],
  )
