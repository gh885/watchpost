import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type CreateTokenArgs, ProjectIdSchema } from "@watchpost/contract"
import { Schema } from "effect"

import { request } from "#/shared/api/client.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const tokenKeys = {
  list: (userId: string | undefined) => ["tokens", userId] as const,
}

export function useTokens(userId: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: tokenKeys.list(userId),
      enabled: userId !== undefined,
      queryFn: ({ signal }) => request((api) => api.tokens.listTokens(), signal),
    }),
  )
}

export function useCreateToken(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      readonly name: string | undefined
      readonly scopes: CreateTokenArgs["payload"]["scopes"]
      readonly projectIds: readonly string[]
      readonly expiresInDays: number | undefined
    }) =>
      request((api) =>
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tokenKeys.list(userId) }),
  })
}

export function useRevokeToken(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (tokenId: string) =>
      request((api) => api.tokens.revokeToken({ params: { tokenId } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tokenKeys.list(userId) }),
  })
}
