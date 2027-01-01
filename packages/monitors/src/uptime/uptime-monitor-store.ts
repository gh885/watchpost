import type { NotFoundError } from "@watchpost/failure"
import { Database, Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, Effect, Layer, type Option } from "effect"

import type { MonitorMutationError, MonitorStoreError, MonitorWriteError } from "../model.ts"
import { executeClaimDueUptime, executeRecordUptimeCheck } from "./check.ts"
import { listChecks, listIncidents, pruneHistory } from "./history.ts"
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
import {
  createMonitor,
  getMonitor,
  listMonitors,
  removeMonitor,
  updateMonitor,
} from "./monitors.ts"

export type ListUptimeChecksOptions = {
  readonly status: Option.Option<UptimeCheckStatus>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

export type ListUptimeIncidentsOptions = {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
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
    ) => Effect.Effect<readonly UptimeMonitor[], MonitorStoreError, Db>
    readonly get: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
    ) => Effect.Effect<UptimeMonitor, MonitorStoreError | NotFoundError, Db>
    readonly create: (
      projectId: ProjectId,
      input: CreateUptimeMonitorInput,
    ) => Effect.Effect<UptimeMonitor, MonitorWriteError, Db>
    readonly update: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      input: UpdateUptimeMonitorInput,
    ) => Effect.Effect<UptimeMonitor, MonitorMutationError, Db>
    readonly remove: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
    ) => Effect.Effect<Pick<UptimeMonitor, "id" | "name">, MonitorStoreError | NotFoundError, Db>
    readonly listChecks: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      options: ListUptimeChecksOptions,
    ) => Effect.Effect<Page<UptimeCheck>, MonitorStoreError | NotFoundError, Db>
    readonly listIncidents: (
      projectId: ProjectId,
      monitorId: UptimeMonitorId,
      options: ListUptimeIncidentsOptions,
    ) => Effect.Effect<Page<UptimeIncident>, MonitorStoreError | NotFoundError, Db>
    readonly claimDue: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<readonly DueUptimeMonitor[], MonitorStoreError>
    readonly recordCheckResult: (
      input: RecordUptimeCheckInput,
    ) => Effect.Effect<boolean, MonitorStoreError>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<
      { readonly checks: number; readonly incidents: number },
      MonitorStoreError,
      Db
    >
  }
>()("watchpost/monitors/UptimeMonitorStore") {
  static readonly layer = Layer.effect(
    UptimeMonitorStore,
    Effect.gen(function* () {
      const database = yield* Database
      return UptimeMonitorStore.of({
        list: listMonitors,
        get: getMonitor,
        create: createMonitor,
        update: updateMonitor,
        remove: removeMonitor,
        listChecks,
        listIncidents,
        claimDue: Effect.fn("UptimeMonitorStore.claimDue")(function* (nowSeconds, limit) {
          return yield* database.transaction(
            Effect.gen(function* () {
              return yield* executeClaimDueUptime(yield* Db, nowSeconds, limit)
            }),
          )
        }),
        recordCheckResult: Effect.fn("UptimeMonitorStore.recordCheckResult")(function* (input) {
          return yield* database.transaction(
            Effect.gen(function* () {
              return yield* executeRecordUptimeCheck(yield* Db, input)
            }),
          )
        }),
        prune: pruneHistory,
      })
    }),
  )
}
