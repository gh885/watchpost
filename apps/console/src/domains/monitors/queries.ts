import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import type {
  CheckInStatus,
  CreateCronMonitorArgs,
  CronMonitorId,
  ProjectId,
  UpdateCronMonitorArgs,
} from "@watchpost/contract"
import { Option } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { initialCursor, projectScope } from "#/shared/query/queries.ts"

export const monitorQueries = {
  all: (projectId: ProjectId) => [...projectScope(projectId), "monitors"] as const,
  crons: (projectId: ProjectId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "crons"] as const,
      queryFn: ({ signal }) =>
        runApi((api) => api.monitors.listCronMonitors({ params: { projectId } }), signal).then(
          (res) => res.monitors,
        ),
    }),
  cron: (projectId: ProjectId, monitorId: CronMonitorId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "cron", monitorId] as const,
      queryFn: ({ signal }) =>
        runApi((api) => api.monitors.getCronMonitor({ params: { projectId, monitorId } }), signal),
    }),
  checkInsPrefix: (projectId: ProjectId, monitorId: CronMonitorId) =>
    [...monitorQueries.all(projectId), "cron", monitorId, "checkins"] as const,
  checkIns: (
    projectId: ProjectId,
    monitorId: CronMonitorId,
    filters?: { readonly environment?: string; readonly status?: CheckInStatus },
  ) =>
    infiniteQueryOptions({
      queryKey: [...monitorQueries.checkInsPrefix(projectId, monitorId), filters ?? {}] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.monitors.listCronCheckIns({
              params: { projectId, monitorId },
              query: compact({
                environment: filters?.environment,
                status: filters?.status,
                limit: 30,
                cursor: pageParam,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  incidents: (projectId: ProjectId, monitorId: CronMonitorId, environment?: string) =>
    infiniteQueryOptions({
      queryKey: [
        ...monitorQueries.all(projectId),
        "cron",
        monitorId,
        "incidents",
        { environment },
      ] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.monitors.listCronIncidents({
              params: { projectId, monitorId },
              query: compact({
                environment,
                limit: 25,
                cursor: pageParam,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  deliveries: (projectId: ProjectId, monitorId: CronMonitorId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "cron", monitorId, "deliveries"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.monitors.listCronDeliveries({
              params: { projectId, monitorId },
              query: { limit: 30 },
            }),
          signal,
        ).then((res) => res.deliveries),
    }),
}

export const useCreateCronMonitor = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (payload: CreateCronMonitorArgs["payload"]) =>
      runApi((api) => api.monitors.createCronMonitor({ params: { projectId }, payload })),
    () => [monitorQueries.crons(projectId).queryKey],
  )

export const useUpdateCronMonitor = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (input: {
      readonly monitorId: CronMonitorId
      readonly payload: UpdateCronMonitorArgs["payload"]
    }) =>
      runApi((api) =>
        api.monitors.updateCronMonitor({
          params: { projectId, monitorId: input.monitorId },
          payload: input.payload,
        }),
      ),
    (_, input) => [
      monitorQueries.crons(projectId).queryKey,
      monitorQueries.cron(projectId, input.monitorId).queryKey,
    ],
  )

export const useDeleteCronMonitor = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (monitorId: CronMonitorId) =>
      runApi((api) => api.monitors.deleteCronMonitor({ params: { projectId, monitorId } })),
    () => [monitorQueries.crons(projectId).queryKey],
  )

export const useSetCronMonitorEnvMuted = (projectId: ProjectId, monitorId: CronMonitorId) =>
  useInvalidatingMutation(
    (input: { readonly environment: string; readonly is_muted: boolean }) =>
      runApi((api) =>
        api.monitors.setCronMonitorEnvMuted({
          params: { projectId, monitorId, environment: input.environment },
          payload: { is_muted: input.is_muted },
        }),
      ),
    () => [
      monitorQueries.crons(projectId).queryKey,
      monitorQueries.cron(projectId, monitorId).queryKey,
    ],
  )
