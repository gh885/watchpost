import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query"
import { Option, Schema } from "effect"

import { toast } from "@/index.ts"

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
  return {
    onSuccess: (data: TData) => {
      options.onSuccess?.(data)
      if (options.success !== undefined) {
        const title =
          typeof options.success === "function" ? options.success(data) : options.success
        toast.add({ title, type: "success" })
      }
    },
    ...(options.error === undefined
      ? {}
      : {
          onError: (error: unknown) => {
            const detail = Option.getOrUndefined(decodeProblemDetail(error))?.detail
            const description = detail !== undefined && detail !== "" ? detail : undefined
            toast.add({
              title: options.error,
              ...(description === undefined ? {} : { description }),
              type: "error",
            })
          },
        }),
  }
}
