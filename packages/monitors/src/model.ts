import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import { Schema } from "effect"

export const DEFAULT_MONITOR_ENVIRONMENT = "production"
export const MAX_MONITOR_NAME_LENGTH = 128
export const MAX_MONITOR_ACTIONS = 20

export const MONITOR_STATUS_VALUES = ["active", "disabled"] as const
export const MonitorStatusSchema = Schema.Literals(MONITOR_STATUS_VALUES)
export type MonitorStatus = typeof MonitorStatusSchema.Type

export const MONITOR_KIND_VALUES = ["cron", "uptime"] as const
export const MonitorKindSchema = Schema.Literals(MONITOR_KIND_VALUES)
export type MonitorKind = typeof MonitorKindSchema.Type

export const MonitorNameSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MAX_MONITOR_NAME_LENGTH),
)

export type MonitorStoreError = UnavailableError | CorruptError
export type MonitorWriteError = MonitorStoreError | InvalidError
export type MonitorMutationError = MonitorWriteError | NotFoundError
