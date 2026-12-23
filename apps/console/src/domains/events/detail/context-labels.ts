import { Option } from "effect"
import type { TFunction } from "i18next"

import type { ContextCardView } from "./context-cards.ts"

const titleForKey = (key: string, t: TFunction<"issues">): string | undefined => {
  switch (key) {
    case "response":
      return t("detail.contexts.titleResponse")
    case "feedback":
      return t("detail.contexts.titleFeedback")
    case "user":
      return t("detail.contexts.titleUser")
    case "browser":
      return t("detail.contexts.titleBrowser")
    case "runtime":
      return t("detail.contexts.titleRuntime")
    case "os":
      return t("detail.contexts.titleOs")
    case "app":
      return t("detail.contexts.titleApp")
    case "device":
      return t("detail.contexts.titleDevice")
    case "culture":
    case "Current Culture":
      return t("detail.contexts.titleCulture")
    case "trace":
      return t("detail.contexts.titleTrace")
    case "client_os":
      return t("detail.contexts.titleClientOs")
    case "replay":
      return t("detail.contexts.titleReplay")
    case "profile":
      return t("detail.contexts.titleProfile")
    default:
      return undefined
  }
}

export const contextTitle = (card: ContextCardView, t: TFunction<"issues">): string =>
  Option.match(card.titleOverride, {
    onNone: () => {
      const translated =
        card.alias === "client_os"
          ? titleForKey("client_os", t)
          : (titleForKey(card.type, t) ?? titleForKey(card.alias, t))
      return translated ?? (card.type === "default" ? card.alias : card.type)
    },
    onSome: (title) => title,
  })

const CONTEXT_FIELD_TYPES = new Set([
  "user",
  "browser",
  "runtime",
  "os",
  "app",
  "device",
  "culture",
  "trace",
])

export const contextFieldLabel = (type: string, key: string, t: TFunction<"issues">): string => {
  if (!CONTEXT_FIELD_TYPES.has(type)) return key
  switch (key) {
    case "name":
      return type === "user" ||
        type === "browser" ||
        type === "runtime" ||
        type === "os" ||
        type === "device"
        ? t("detail.contexts.labelName")
        : key
    case "version":
      return type === "browser" || type === "runtime" || type === "os"
        ? t("detail.contexts.labelVersion")
        : key
    case "build":
      return type === "runtime" || type === "os" ? t("detail.contexts.labelBuild") : key
    case "raw_description":
      return type === "runtime" || type === "os" ? t("detail.contexts.labelRawDescription") : key
    case "free_memory":
      return type === "app" || type === "device" ? t("detail.contexts.labelFreeMemory") : key
    default:
      break
  }
  switch (`${type}:${key}`) {
    case "user:id":
    case "app:app_id":
      return t("detail.contexts.labelId")
    case "user:username":
      return t("detail.contexts.labelUsername")
    case "user:email":
      return t("detail.contexts.labelEmail")
    case "user:ip_address":
      return t("detail.contexts.labelIpAddress")
    case "user:geo":
      return t("detail.contexts.labelGeography")
    case "os:kernel_version":
      return t("detail.contexts.labelKernelVersion")
    case "os:rooted":
      return t("detail.contexts.labelRooted")
    case "app:start_time":
      return t("detail.contexts.labelStartTime")
    case "app:device_app_hash":
      return t("detail.contexts.labelDevice")
    case "app:build_type":
      return t("detail.contexts.labelBuildType")
    case "app:app_identifier":
      return t("detail.contexts.labelBuildId")
    case "app:app_name":
      return t("detail.contexts.labelBuildName")
    case "app:app_version":
      return t("detail.contexts.labelVersion")
    case "app:app_build":
      return t("detail.contexts.labelAppBuild")
    case "app:in_foreground":
      return t("detail.contexts.labelInForeground")
    case "app:app_memory":
      return t("detail.contexts.labelMemoryUsage")
    case "device:family":
      return t("detail.contexts.labelFamily")
    case "device:model":
      return t("detail.contexts.labelModel")
    case "device:model_id":
      return t("detail.contexts.labelModelId")
    case "device:cpu_description":
      return t("detail.contexts.labelCpuDescription")
    case "device:arch":
      return t("detail.contexts.labelArchitecture")
    case "device:battery_level":
      return t("detail.contexts.labelBatteryLevel")
    case "device:battery_status":
      return t("detail.contexts.labelBatteryStatus")
    case "device:orientation":
      return t("detail.contexts.labelOrientation")
    case "device:memory_size":
      return t("detail.contexts.labelMemorySize")
    case "device:usable_memory":
      return t("detail.contexts.labelUsableMemory")
    case "device:boot_time":
      return t("detail.contexts.labelBootTime")
    case "culture:calendar":
      return t("detail.contexts.labelCalendar")
    case "culture:display_name":
      return t("detail.contexts.labelDisplayName")
    case "culture:locale":
      return t("detail.contexts.labelLocale")
    case "culture:is_24_hour_format":
      return t("detail.contexts.labelUses24hFormat")
    case "culture:timezone":
      return t("detail.contexts.labelTimezone")
    case "trace:trace_id":
      return t("detail.contexts.labelTraceId")
    case "trace:span_id":
      return t("detail.contexts.labelSpanId")
    case "trace:parent_span_id":
      return t("detail.contexts.labelParentSpanId")
    case "trace:op":
      return t("detail.contexts.labelOperationName")
    case "trace:status":
      return t("detail.contexts.labelStatus")
    case "trace:exclusive_time":
      return t("detail.contexts.labelExclusiveTime")
    case "trace:client_sample_rate":
      return t("detail.contexts.labelClientSampleRate")
    case "trace:origin":
      return t("detail.contexts.labelOrigin")
    case "trace:data":
      return t("detail.contexts.labelData")
    default:
      return key
  }
}
