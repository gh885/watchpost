import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query"
import type {
  CheckInStatus,
  CronMonitor,
  CronMonitorId,
  UptimeMonitor,
  ProjectId,
  UpdateCronMonitorArgs,
  UpdateUptimeMonitorArgs,
  UptimeCheckStatus,
  UptimeMonitorId,
} from "@watchpost/contract"
import { Option } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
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
      select: ({ pages }) => pages.flatMap((page) => page.checkins),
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
      select: ({ pages }) => pages.flatMap((page) => page.incidents),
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
  uptimes: (projectId: ProjectId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "uptimes"] as const,
      queryFn: ({ signal }) =>
        runApi((api) => api.monitors.listUptimeMonitors({ params: { projectId } }), signal).then(
          (res) => res.monitors,
        ),
    }),
  uptime: (projectId: ProjectId, monitorId: UptimeMonitorId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "uptime", monitorId] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) => api.monitors.getUptimeMonitor({ params: { projectId, monitorId } }),
          signal,
        ),
    }),
  uptimeChecks: (projectId: ProjectId, monitorId: UptimeMonitorId, status?: UptimeCheckStatus) =>
    infiniteQueryOptions({
      queryKey: [
        ...monitorQueries.all(projectId),
        "uptime",
        monitorId,
        "checks",
        { status },
      ] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.monitors.listUptimeChecks({
              params: { projectId, monitorId },
              query: compact({
                status,
                limit: 30,
                cursor: pageParam,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  uptimeIncidents: (projectId: ProjectId, monitorId: UptimeMonitorId) =>
    infiniteQueryOptions({
      queryKey: [...monitorQueries.all(projectId), "uptime", monitorId, "incidents"] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.monitors.listUptimeIncidents({
              params: { projectId, monitorId },
              query: compact({
                limit: 25,
                cursor: pageParam,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
      select: ({ pages }) => pages.flatMap((page) => page.incidents),
    }),
  uptimeDeliveries: (projectId: ProjectId, monitorId: UptimeMonitorId) =>
    queryOptions({
      queryKey: [...monitorQueries.all(projectId), "uptime", monitorId, "deliveries"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.monitors.listUptimeDeliveries({
              params: { projectId, monitorId },
              query: { limit: 30 },
            }),
          signal,
        ).then((res) => res.deliveries),
    }),
}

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

export type SaveMonitor =
  | {
      readonly kind: "cron"
      readonly monitorId: CronMonitorId | undefined
      readonly payload: UpdateCronMonitorArgs["payload"]
    }
  | {
      readonly kind: "uptime"
      readonly monitorId: UptimeMonitorId | undefined
      readonly payload: UpdateUptimeMonitorArgs["payload"]
    }

export const useSaveMonitor = (projectId: ProjectId) =>
  useInvalidatingMutation(
    ({ kind, monitorId, payload }: SaveMonitor): Promise<CronMonitor | UptimeMonitor> => {
      if (kind === "cron") {
        if (monitorId === undefined)
          return runApi((api) => api.monitors.createCronMonitor({ params: { projectId }, payload }))
        return runApi((api) =>
          api.monitors.updateCronMonitor({ params: { projectId, monitorId }, payload }),
        )
      }
      if (monitorId === undefined)
        return runApi((api) => api.monitors.createUptimeMonitor({ params: { projectId }, payload }))
      return runApi((api) =>
        api.monitors.updateUptimeMonitor({ params: { projectId, monitorId }, payload }),
      )
    },
    (monitor) =>
      "slug" in monitor
        ? [
            monitorQueries.crons(projectId).queryKey,
            monitorQueries.cron(projectId, monitor.id).queryKey,
          ]
        : [
            monitorQueries.uptimes(projectId).queryKey,
            monitorQueries.uptime(projectId, monitor.id).queryKey,
          ],
  )

export const useDeleteMonitor = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (monitor: CronMonitor | UptimeMonitor) =>
      "slug" in monitor
        ? runApi((api) =>
            api.monitors.deleteCronMonitor({ params: { projectId, monitorId: monitor.id } }),
          )
        : runApi((api) =>
            api.monitors.deleteUptimeMonitor({ params: { projectId, monitorId: monitor.id } }),
          ),
    (_, monitor) => [
      "slug" in monitor
        ? monitorQueries.crons(projectId).queryKey
        : monitorQueries.uptimes(projectId).queryKey,
    ],
  )
