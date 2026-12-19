export const hasId = (value?: string): value is string => value !== undefined && value !== ""

export const organizationScope = (organizationId?: string) =>
  ["organizations", organizationId] as const

export const projectScope = (projectId?: string) => ["projects", projectId] as const
