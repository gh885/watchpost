import type { TraceId } from "@watchpost/events/interfaces"
import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type {
  CheckInStatus,
  CreateCronMonitorInput,
  CronCheckIn,
  CronIncident,
  CronMonitor,
  CronMonitorEnv,
  CronMonitorId,
  UpdateCronMonitorInput,
} from "./model.ts"
import type { UpsertConfigPayload } from "./schedule.ts"

export type CronStoreError = UnavailableError | CorruptError
export type CronWriteError = CronStoreError | InvalidError
export type CronMutationError = CronWriteError | NotFoundError

export type CronCursor = {
  readonly timestamp: number
  readonly id: string
}

export type CronPage<T> = {
  readonly items: readonly T[]
  readonly nextCursor: Option.Option<CronCursor>
}

export type ListCheckInsOptions = {
  readonly environment: Option.Option<string>
  readonly status: Option.Option<CheckInStatus>
  readonly limit: number
  readonly cursor: Option.Option<CronCursor>
}

export type ListIncidentsOptions = {
  readonly environment: Option.Option<string>
  readonly limit: number
  readonly cursor: Option.Option<CronCursor>
}

export type RecordCheckInInput = {
  readonly projectId: ProjectId
  readonly monitorSlug: string
  readonly checkInId: Option.Option<string>
  readonly useLatest: boolean
  readonly status: "ok" | "error" | "in_progress"
  readonly environment: Option.Option<string>
  readonly durationMs: Option.Option<number>
  readonly release: Option.Option<string>
  readonly traceId: Option.Option<TraceId>
  readonly monitorConfig: Option.Option<UpsertConfigPayload>
  readonly receivedAt: number
}

export type RecordCheckInResult =
  | { readonly outcome: "accepted"; readonly checkIn: CronCheckIn }
  | { readonly outcome: "ignored"; readonly reason: string }

/** @effect-expect-leaking Db */
export class CronMonitorStore extends Context.Service<
  CronMonitorStore,
  {
    readonly list: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly CronMonitor[], CronStoreError, Db>
    readonly get: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
    ) => Effect.Effect<CronMonitor, CronStoreError | NotFoundError, Db>
    readonly create: (
      projectId: ProjectId,
      input: CreateCronMonitorInput,
    ) => Effect.Effect<CronMonitor, CronWriteError, Db>
    readonly update: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      input: UpdateCronMonitorInput,
    ) => Effect.Effect<CronMonitor, CronMutationError, Db>
    readonly remove: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
    ) => Effect.Effect<void, CronStoreError | NotFoundError, Db>
    readonly setEnvironmentMuted: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      environment: string,
      isMuted: boolean,
    ) => Effect.Effect<CronMonitorEnv, CronStoreError | NotFoundError, Db>
    readonly listCheckIns: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      options: ListCheckInsOptions,
    ) => Effect.Effect<CronPage<CronCheckIn>, CronStoreError | NotFoundError, Db>
    readonly listIncidents: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      options: ListIncidentsOptions,
    ) => Effect.Effect<CronPage<CronIncident>, CronStoreError | NotFoundError, Db>
    readonly recordCheckIn: (
      input: RecordCheckInInput,
    ) => Effect.Effect<RecordCheckInResult, CronStoreError>
    readonly sweepMissed: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<number, CronStoreError>
    readonly sweepTimeouts: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<number, CronStoreError>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<
      { readonly checkIns: number; readonly incidents: number },
      CronStoreError,
      Db
    >
  }
>()("watchpost/monitors/CronMonitorStore") {}
