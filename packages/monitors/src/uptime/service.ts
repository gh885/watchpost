import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { CronCursor, CronPage } from "../crons/service.ts"
import type {
  CreateUptimeMonitorInput,
  UpdateUptimeMonitorInput,
  UptimeCheck,
  UptimeCheckStatus,
  UptimeFailureReason,
  UptimeHeader,
  UptimeHttpMethod,
  UptimeIncident,
  UptimeMonitor,
  UptimeMonitorId,
} from "./model.ts"

export type UptimeStoreError = UnavailableError | CorruptError
export type UptimeWriteError = UptimeStoreError | InvalidError
export type UptimeMutationError = UptimeWriteError | NotFoundError

export type ListUptimeChecksOptions = {
  readonly status: Option.Option<UptimeCheckStatus>
  readonly limit: number
  readonly cursor: Option.Option<CronCursor>
}

export type ListUptimeIncidentsOptions = {
  readonly limit: number
  readonly cursor: Option.Option<CronCursor>
}

export type DueUptimeMonitor = {
  readonly id: UptimeMonitorId
  readonly projectId: ProjectId
  readonly url: string
  readonly method: UptimeHttpMethod
  readonly headers: readonly UptimeHeader[]
  readonly body: Option.Option<string>
  readonly timeoutMs: number
  readonly expectedStatus: Option.Option<number>
  readonly bodyContains: Option.Option<string>
  readonly followRedirects: boolean
}

export type RecordUptimeCheckInput = {
  readonly monitorId: UptimeMonitorId
  readonly status: UptimeCheckStatus
  readonly reason: Option.Option<UptimeFailureReason>
  readonly httpStatusCode: Option.Option<number>
  readonly durationMs: number
  readonly errorMessage: Option.Option<string>
  readonly checkedAt: number
}

/** @effect-expect-leaking Db */
export class UptimeMonitorStore extends Context.Service<
  UptimeMonitorStore,
  {
    readonly list: (
      projectId: ProjectId,
    ) => Effect.Effect<readonly UptimeMonitor[], UptimeStoreError, Db>
    readonly get: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
    ) => Effect.Effect<UptimeMonitor, UptimeStoreError | NotFoundError, Db>
    readonly create: (
      projectId: ProjectId,
      input: CreateUptimeMonitorInput,
    ) => Effect.Effect<UptimeMonitor, UptimeWriteError, Db>
    readonly update: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      input: UpdateUptimeMonitorInput,
    ) => Effect.Effect<UptimeMonitor, UptimeMutationError, Db>
    readonly remove: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
    ) => Effect.Effect<void, UptimeStoreError | NotFoundError, Db>
    readonly listChecks: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      options: ListUptimeChecksOptions,
    ) => Effect.Effect<CronPage<UptimeCheck>, UptimeStoreError | NotFoundError, Db>
    readonly listIncidents: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      options: ListUptimeIncidentsOptions,
    ) => Effect.Effect<CronPage<UptimeIncident>, UptimeStoreError | NotFoundError, Db>
    readonly claimDue: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<readonly DueUptimeMonitor[], UptimeStoreError>
    readonly recordCheckResult: (
      input: RecordUptimeCheckInput,
    ) => Effect.Effect<boolean, UptimeStoreError>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<
      { readonly checks: number; readonly incidents: number },
      UptimeStoreError,
      Db
    >
  }
>()("watchpost/monitors/UptimeMonitorStore") {}
