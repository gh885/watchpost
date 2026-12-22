import type { Cursor, OrganizationId, ProjectId } from "@watchpost/contract"

export const initialCursor: Cursor | undefined = undefined

export function prefetch(promise: Promise<unknown>): void {
  void promise.catch(() => undefined)
}

export const hasId = <T extends string>(value?: T): value is T =>
  value !== undefined && value !== ""

export const organizationScope = (organizationId?: OrganizationId) =>
  ["organizations", organizationId] as const

export const projectScope = (projectId?: ProjectId) => ["projects", projectId] as const
