import type { Cursor, ListIssuesArgs, OrganizationId, ProjectId } from "@watchpost/contract"

export const initialCursor: Cursor | undefined = undefined
export const initialListCursor: ListIssuesArgs["query"]["cursor"] = undefined

export function prefetch(promise: Promise<unknown>): void {
  void promise.catch(() => undefined)
}

export const hasId = <T extends string>(value?: T): value is T =>
  value !== undefined && value !== ""

export const organizationScope = (organizationId?: OrganizationId) =>
  ["organizations", organizationId] as const

export const projectScope = (projectId?: ProjectId) => ["projects", projectId] as const

export const dedupePages = <TPage, TItem>(
  pages: readonly TPage[],
  itemsOf: (page: TPage) => readonly TItem[],
  keyOf: (item: TItem) => string,
): TItem[] => [
  ...new Map(pages.flatMap(itemsOf).map((item) => [keyOf(item), item] as const)).values(),
]
