import type { Cursor } from "@watchpost/contract"

export const initialCursor: Cursor | undefined = undefined

export function prefetch(promise: Promise<unknown>): void {
  void promise.catch(() => undefined)
}

export const hasId = (value?: string): value is string => value !== undefined && value !== ""

export const organizationScope = (organizationId?: string) =>
  ["organizations", organizationId] as const

export const projectScope = (projectId?: string) => ["projects", projectId] as const
