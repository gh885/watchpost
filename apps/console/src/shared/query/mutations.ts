import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query"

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
