import type { CheckInMonitorConfig, TraceId } from "@watchpost/events/interfaces"
import type { NotFoundError } from "@watchpost/failure"
import { Database, Db, TxDb } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, Effect, Layer, type Option } from "effect"
import { SecureRandom } from "effect/crypto"

import type { MonitorMutationError, MonitorStoreError, MonitorWriteError } from "../model.ts"
import { executeRecordCheckIn } from "./check-in.ts"
import { listCheckIns, listIncidents, pruneHistory } from "./history.ts"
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
import {
  createMonitor,
  getMonitor,
  listMonitors,
  removeMonitor,
  setEnvironmentMuted,
  updateMonitor,
} from "./monitors.ts"
import { executeSweepMissed, executeSweepTimeouts } from "./sweep.ts"

export type ListCheckInsOptions = {
  readonly environment: Option.Option<string>
  readonly status: Option.Option<CheckInStatus>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

export type ListIncidentsOptions = {
  readonly environment: Option.Option<string>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

export type RecordCheckInInput = {
  readonly projectId: ProjectId
  readonly monitorSlug: string
  readonly checkInId: Option.Option<string>
  readonly useLatest: boolean
  readonly status: Exclude<CheckInStatus, "missed" | "timeout">
  readonly environment: Option.Option<string>
  readonly durationMs: Option.Option<number>
  readonly release: Option.Option<string>
  readonly traceId: Option.Option<TraceId>
  readonly monitorConfig: Option.Option<CheckInMonitorConfig>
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
    ) => Effect.Effect<readonly CronMonitor[], MonitorStoreError, Db>
    readonly get: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
    ) => Effect.Effect<CronMonitor, MonitorStoreError | NotFoundError, Db>
    readonly create: (
      projectId: ProjectId,
      input: CreateCronMonitorInput,
    ) => Effect.Effect<CronMonitor, MonitorWriteError, Db>
    readonly update: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      input: UpdateCronMonitorInput,
    ) => Effect.Effect<CronMonitor, MonitorMutationError, Db>
    readonly remove: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
    ) => Effect.Effect<Pick<CronMonitor, "id" | "name">, MonitorStoreError | NotFoundError, Db>
    readonly setEnvironmentMuted: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      environment: string,
      isMuted: boolean,
    ) => Effect.Effect<CronMonitorEnv, MonitorStoreError | NotFoundError, Db>
    readonly listCheckIns: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      options: ListCheckInsOptions,
    ) => Effect.Effect<Page<CronCheckIn>, MonitorStoreError | NotFoundError, Db>
    readonly listIncidents: (
      projectId: ProjectId,
      monitorId: CronMonitorId,
      options: ListIncidentsOptions,
    ) => Effect.Effect<Page<CronIncident>, MonitorStoreError | NotFoundError, Db>
    readonly recordCheckIn: (
      input: RecordCheckInInput,
    ) => Effect.Effect<RecordCheckInResult, MonitorStoreError, TxDb>
    readonly sweepMissed: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<number, MonitorStoreError>
    readonly sweepTimeouts: (
      nowSeconds: number,
      limit: number,
    ) => Effect.Effect<number, MonitorStoreError>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<
      { readonly checkIns: number; readonly incidents: number },
      MonitorStoreError,
      Db
    >
  }
>()("watchpost/monitors/CronMonitorStore") {
  static readonly layer = Layer.effect(
    CronMonitorStore,
    Effect.gen(function* () {
      const database = yield* Database
      const random = yield* SecureRandom.SecureRandom
      return CronMonitorStore.of({
        list: listMonitors,
        get: getMonitor,
        create: createMonitor,
        update: updateMonitor,
        remove: removeMonitor,
        setEnvironmentMuted,
        listCheckIns,
        listIncidents,
        recordCheckIn: Effect.fn("CronMonitorStore.recordCheckIn")(function* (input) {
          return yield* executeRecordCheckIn(yield* TxDb, random, input)
        }),
        sweepMissed: Effect.fn("CronMonitorStore.sweepMissed")(function* (nowSeconds, limit) {
          return yield* database.transaction(
            Effect.gen(function* () {
              return yield* executeSweepMissed(yield* Db, random, nowSeconds, limit)
            }),
          )
        }),
        sweepTimeouts: Effect.fn("CronMonitorStore.sweepTimeouts")(function* (nowSeconds, limit) {
          return yield* database.transaction(
            Effect.gen(function* () {
              return yield* executeSweepTimeouts(yield* Db, nowSeconds, limit)
            }),
          )
        }),
        prune: pruneHistory,
      })
    }),
  )
}
