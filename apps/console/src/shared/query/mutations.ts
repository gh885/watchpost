import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query"
import type { Effect } from "effect"

import { runApi, type ApiClient } from "#/shared/api/client.ts"
import { toast } from "@/components/ui/toast.tsx"

export type ApiMutation<TData, TError, TVariables> = (
  variables: TVariables,
  api: ApiClient["Service"],
) => Effect.Effect<TData, TError>

export function useApiMutation<TData, TError, TVariables>({
  mutation,
  onSuccess,
}: {
  readonly mutation: ApiMutation<TData, TError, TVariables>
  readonly onSuccess: (data: TData, variables: TVariables) => void | Promise<unknown>
}) {
  return useMutation<TData, TError, TVariables>({
    mutationFn: (variables) => runApi((api) => mutation(variables, api)),
    onSuccess,
  })
}

export function useInvalidatingMutation<TData, TError, TVariables>(
  mutation: ApiMutation<TData, TError, TVariables>,
  invalidate: (data: TData, variables: TVariables) => readonly QueryKey[],
) {
  const client = useQueryClient()
  return useApiMutation({
    mutation,
    onSuccess: (data, variables) =>
      Promise.all(
        invalidate(data, variables).map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  })
}

const errorDetail = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null || !("detail" in error)) return undefined
  return typeof error.detail === "string" ? error.detail : undefined
}

export function mutationToast<TData = unknown>(options: {
  readonly success?: string | ((data: TData) => string)
  readonly error?: string
  readonly onSuccess?: (data: TData) => void
}) {
  const onSuccess = (data: TData) => {
    options.onSuccess?.(data)
    if (options.success === undefined) return
    const title = typeof options.success === "function" ? options.success(data) : options.success
    toast.add({ title, type: "success" })
  }
  if (options.error === undefined) return { onSuccess }
  const onError = (error: unknown) => {
    const detail = errorDetail(error)
    toast.add({
      title: options.error,
      description: detail === "" ? undefined : detail,
      type: "error",
    })
  }
  return { onSuccess, onError }
}
