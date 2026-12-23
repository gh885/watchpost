import { Option } from "effect"
import type { TFunction } from "i18next"

import type { ContextCardView } from "./context-cards.ts"

const TITLE_LABELS: Readonly<Record<string, (t: TFunction<"issues">) => string>> = {
  response: (t: TFunction<"issues">) => t("detail.contexts.titleResponse"),
  feedback: (t: TFunction<"issues">) => t("detail.contexts.titleFeedback"),
  user: (t: TFunction<"issues">) => t("detail.contexts.titleUser"),
  browser: (t: TFunction<"issues">) => t("detail.contexts.titleBrowser"),
  runtime: (t: TFunction<"issues">) => t("detail.contexts.titleRuntime"),
  os: (t: TFunction<"issues">) => t("detail.contexts.titleOs"),
  app: (t: TFunction<"issues">) => t("detail.contexts.titleApp"),
  device: (t: TFunction<"issues">) => t("detail.contexts.titleDevice"),
  culture: (t: TFunction<"issues">) => t("detail.contexts.titleCulture"),
  "Current Culture": (t: TFunction<"issues">) => t("detail.contexts.titleCulture"),
  trace: (t: TFunction<"issues">) => t("detail.contexts.titleTrace"),
  client_os: (t: TFunction<"issues">) => t("detail.contexts.titleClientOs"),
  replay: (t: TFunction<"issues">) => t("detail.contexts.titleReplay"),
  profile: (t: TFunction<"issues">) => t("detail.contexts.titleProfile"),
}

const labelName = (t: TFunction<"issues">) => t("detail.contexts.labelName")
const labelVersion = (t: TFunction<"issues">) => t("detail.contexts.labelVersion")
const labelBuild = (t: TFunction<"issues">) => t("detail.contexts.labelBuild")
const labelRawDescription = (t: TFunction<"issues">) => t("detail.contexts.labelRawDescription")
const labelFreeMemory = (t: TFunction<"issues">) => t("detail.contexts.labelFreeMemory")
const labelId = (t: TFunction<"issues">) => t("detail.contexts.labelId")

const FIELD_LABELS: Readonly<Record<string, (t: TFunction<"issues">) => string>> = {
  "user:id": labelId,
  "user:name": labelName,
  "user:username": (t: TFunction<"issues">) => t("detail.contexts.labelUsername"),
  "user:email": (t: TFunction<"issues">) => t("detail.contexts.labelEmail"),
  "user:ip_address": (t: TFunction<"issues">) => t("detail.contexts.labelIpAddress"),
  "user:geo": (t: TFunction<"issues">) => t("detail.contexts.labelGeography"),
  "browser:name": labelName,
  "browser:version": labelVersion,
  "runtime:name": labelName,
  "runtime:version": labelVersion,
  "runtime:build": labelBuild,
  "runtime:raw_description": labelRawDescription,
  "os:name": labelName,
  "os:version": labelVersion,
  "os:build": labelBuild,
  "os:kernel_version": (t: TFunction<"issues">) => t("detail.contexts.labelKernelVersion"),
  "os:rooted": (t: TFunction<"issues">) => t("detail.contexts.labelRooted"),
  "os:raw_description": labelRawDescription,
  "app:app_id": labelId,
  "app:start_time": (t: TFunction<"issues">) => t("detail.contexts.labelStartTime"),
  "app:device_app_hash": (t: TFunction<"issues">) => t("detail.contexts.labelDevice"),
  "app:build_type": (t: TFunction<"issues">) => t("detail.contexts.labelBuildType"),
  "app:app_identifier": (t: TFunction<"issues">) => t("detail.contexts.labelBuildId"),
  "app:app_name": (t: TFunction<"issues">) => t("detail.contexts.labelBuildName"),
  "app:app_version": labelVersion,
  "app:app_build": (t: TFunction<"issues">) => t("detail.contexts.labelAppBuild"),
  "app:in_foreground": (t: TFunction<"issues">) => t("detail.contexts.labelInForeground"),
  "app:app_memory": (t: TFunction<"issues">) => t("detail.contexts.labelMemoryUsage"),
  "app:free_memory": labelFreeMemory,
  "device:name": labelName,
  "device:family": (t: TFunction<"issues">) => t("detail.contexts.labelFamily"),
  "device:model": (t: TFunction<"issues">) => t("detail.contexts.labelModel"),
  "device:model_id": (t: TFunction<"issues">) => t("detail.contexts.labelModelId"),
  "device:cpu_description": (t: TFunction<"issues">) => t("detail.contexts.labelCpuDescription"),
  "device:arch": (t: TFunction<"issues">) => t("detail.contexts.labelArchitecture"),
  "device:battery_level": (t: TFunction<"issues">) => t("detail.contexts.labelBatteryLevel"),
  "device:battery_status": (t: TFunction<"issues">) => t("detail.contexts.labelBatteryStatus"),
  "device:orientation": (t: TFunction<"issues">) => t("detail.contexts.labelOrientation"),
  "device:memory_size": (t: TFunction<"issues">) => t("detail.contexts.labelMemorySize"),
  "device:free_memory": labelFreeMemory,
  "device:usable_memory": (t: TFunction<"issues">) => t("detail.contexts.labelUsableMemory"),
  "device:boot_time": (t: TFunction<"issues">) => t("detail.contexts.labelBootTime"),
  "culture:calendar": (t: TFunction<"issues">) => t("detail.contexts.labelCalendar"),
  "culture:display_name": (t: TFunction<"issues">) => t("detail.contexts.labelDisplayName"),
  "culture:locale": (t: TFunction<"issues">) => t("detail.contexts.labelLocale"),
  "culture:is_24_hour_format": (t: TFunction<"issues">) => t("detail.contexts.labelUses24hFormat"),
  "culture:timezone": (t: TFunction<"issues">) => t("detail.contexts.labelTimezone"),
  "trace:trace_id": (t: TFunction<"issues">) => t("detail.contexts.labelTraceId"),
  "trace:span_id": (t: TFunction<"issues">) => t("detail.contexts.labelSpanId"),
  "trace:parent_span_id": (t: TFunction<"issues">) => t("detail.contexts.labelParentSpanId"),
  "trace:op": (t: TFunction<"issues">) => t("detail.contexts.labelOperationName"),
  "trace:status": (t: TFunction<"issues">) => t("detail.contexts.labelStatus"),
  "trace:exclusive_time": (t: TFunction<"issues">) => t("detail.contexts.labelExclusiveTime"),
  "trace:client_sample_rate": (t: TFunction<"issues">) =>
    t("detail.contexts.labelClientSampleRate"),
  "trace:origin": (t: TFunction<"issues">) => t("detail.contexts.labelOrigin"),
  "trace:data": (t: TFunction<"issues">) => t("detail.contexts.labelData"),
}

export const contextTitle = (card: ContextCardView, t: TFunction<"issues">): string =>
  Option.match(card.titleOverride, {
    onNone: () => {
      const translator =
        card.alias === "client_os"
          ? TITLE_LABELS.client_os
          : (TITLE_LABELS[card.type] ?? TITLE_LABELS[card.alias])
      return translator !== undefined
        ? translator(t)
        : card.type === "default"
          ? card.alias
          : card.type
    },
    onSome: (title) => title,
  })

export const contextFieldLabel = (type: string, key: string, t: TFunction<"issues">): string => {
  const translator = FIELD_LABELS[`${type}:${key}`]
  return translator !== undefined ? translator(t) : key
}
