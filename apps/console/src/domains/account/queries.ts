import { queryOptions } from "@tanstack/react-query"
import type { CreateTokenArgs } from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

export const tokenQueries = {
  all: ["tokens"] as const,
  list: () =>
    queryOptions({
      queryKey: [...tokenQueries.all, "list"] as const,
      queryFn: ({ signal }) => runApi((api) => api.tokens.listTokens(), signal),
    }),
}

export const useCreateToken = () =>
  useInvalidatingMutation(
    (payload: {
      readonly name?: string | undefined
      readonly scopes: CreateTokenArgs["payload"]["scopes"]
      readonly projectIds: readonly string[]
      readonly expiresInDays?: number | undefined
    }) =>
      runApi((api) =>
        api.tokens.createToken({
          payload: compact({
            name: payload.name,
            scopes: payload.scopes,
            projectIds:
              payload.projectIds.length === 0
                ? undefined
                : payload.projectIds.map((id) => decodeProjectId(id)),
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
