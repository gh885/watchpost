import { Context, Layer, Option } from "effect"

export class PageSize extends Context.Service<PageSize, number>()("watchpost/api/PageSize") {}

export const pageSize = (size: number): Layer.Layer<PageSize> => Layer.succeed(PageSize, size)

export const eventFilters = (query: {
  readonly environment?: string
  readonly release?: string
  readonly start?: number
  readonly end?: number
}) => ({
  environment: Option.fromUndefinedOr(query.environment),
  release: Option.fromUndefinedOr(query.release),
  start: Option.fromUndefinedOr(query.start),
  end: Option.fromUndefinedOr(query.end),
})

export const pagedQuery = <C>(
  query: { readonly query?: string; readonly cursor?: C; readonly limit?: number },
  defaultLimit: number,
) => ({
  query: Option.fromUndefinedOr(query.query),
  cursor: Option.fromUndefinedOr(query.cursor),
  limit: query.limit ?? defaultLimit,
})
