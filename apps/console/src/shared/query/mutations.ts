import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query"
import { Option, Schema } from "effect"

import { toast } from "@/components/ui/toast.tsx"

const decodeProblemDetail = Schema.decodeUnknownOption(Schema.Struct({ detail: Schema.String }))

export function useInvalidatingMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidate: (data: TData, variables: TVariables) => readonly QueryKey[],
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (data, variables) =>
      Promise.all(
        invalidate(data, variables).map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  })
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
    const detail = Option.getOrUndefined(decodeProblemDetail(error))?.detail
    toast.add({
      title: options.error,
      description: detail === "" ? undefined : detail,
      type: "error",
    })
  }
  return { onSuccess, onError }
}
