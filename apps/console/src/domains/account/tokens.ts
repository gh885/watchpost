import { useQuery } from "@tanstack/react-query"
import type { CreateTokenArgs } from "@watchpost/contract"

import { callApi } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

const listKey = (userId: string | undefined) => ["tokens", userId] as const

export const useTokens = (userId: string | undefined) =>
  useQuery({
    queryKey: listKey(userId),
    enabled: userId !== undefined,
    queryFn: ({ signal }) => callApi((api) => api.tokens.listTokens(), signal),
  })

export const useCreateToken = (userId: string | undefined) =>
  useInvalidatingMutation(
    (payload: {
      readonly name: string | undefined
      readonly scopes: CreateTokenArgs["payload"]["scopes"]
      readonly projectIds: readonly string[]
      readonly expiresInDays: number | undefined
    }) =>
      callApi((api) =>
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
    () => [listKey(userId)],
  )

export const useRevokeToken = (userId: string | undefined) =>
  useInvalidatingMutation(
    (tokenId: string) => callApi((api) => api.tokens.revokeToken({ params: { tokenId } })),
    () => [listKey(userId)],
  )
