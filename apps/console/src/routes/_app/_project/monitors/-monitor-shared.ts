import type { QueryClient } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"

import { queryOrNotFound } from "#/shared/router/route.ts"

export const monitorSectionStaticData = { section: "monitors" } as const

export const monitorLoaderDeps = ({
  search,
}: {
  readonly search: { readonly projectId?: ProjectId | undefined }
}) => ({ projectId: search.projectId })

export const monitorRemountDeps = ({
  params,
}: {
  readonly params: { readonly monitorId: string }
}) => params.monitorId

export const monitorDetailLoader = async <MonitorId extends string>(
  context: {
    readonly queryClient: QueryClient
    readonly project?: { readonly projectId: ProjectId } | undefined
  },
  monitorId: MonitorId,
  load: (queryClient: QueryClient, projectId: ProjectId, monitorId: MonitorId) => Promise<unknown>,
) => {
  if (context.project === undefined) return
  await queryOrNotFound(load(context.queryClient, context.project.projectId, monitorId))
}
