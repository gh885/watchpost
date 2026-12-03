import { Context, Layer } from "effect"

export class PageSize extends Context.Service<PageSize, number>()("watchpost/api/PageSize") {}

export const pageSize = (size: number): Layer.Layer<PageSize> => Layer.succeed(PageSize, size)
