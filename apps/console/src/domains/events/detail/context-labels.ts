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

const userFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "id":
      return t("detail.contexts.labelId")
    case "username":
      return t("detail.contexts.labelUsername")
    case "email":
      return t("detail.contexts.labelEmail")
    case "ip_address":
      return t("detail.contexts.labelIpAddress")
    case "name":
      return t("detail.contexts.labelName")
    case "geo":
      return t("detail.contexts.labelGeography")
    default:
      return key
  }
}

const browserFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "name":
      return t("detail.contexts.labelName")
    case "version":
      return t("detail.contexts.labelVersion")
    default:
      return key
  }
}

const runtimeFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "name":
      return t("detail.contexts.labelName")
    case "version":
      return t("detail.contexts.labelVersion")
    case "build":
      return t("detail.contexts.labelBuild")
    case "raw_description":
      return t("detail.contexts.labelRawDescription")
    default:
      return key
  }
}

const osFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "name":
      return t("detail.contexts.labelName")
    case "version":
      return t("detail.contexts.labelVersion")
    case "build":
      return t("detail.contexts.labelBuild")
    case "kernel_version":
      return t("detail.contexts.labelKernelVersion")
    case "rooted":
      return t("detail.contexts.labelRooted")
    case "raw_description":
      return t("detail.contexts.labelRawDescription")
    default:
      return key
  }
}

const appFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "app_id":
      return t("detail.contexts.labelId")
    case "start_time":
      return t("detail.contexts.labelStartTime")
    case "device_app_hash":
      return t("detail.contexts.labelDevice")
    case "build_type":
      return t("detail.contexts.labelBuildType")
    case "app_identifier":
      return t("detail.contexts.labelBuildId")
    case "app_name":
      return t("detail.contexts.labelBuildName")
    case "app_version":
      return t("detail.contexts.labelVersion")
    case "app_build":
      return t("detail.contexts.labelAppBuild")
    case "in_foreground":
      return t("detail.contexts.labelInForeground")
    case "app_memory":
      return t("detail.contexts.labelMemoryUsage")
    case "free_memory":
      return t("detail.contexts.labelFreeMemory")
    default:
      return key
  }
}

const deviceFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "name":
      return t("detail.contexts.labelName")
    case "family":
      return t("detail.contexts.labelFamily")
    case "model":
      return t("detail.contexts.labelModel")
    case "model_id":
      return t("detail.contexts.labelModelId")
    case "cpu_description":
      return t("detail.contexts.labelCpuDescription")
    case "arch":
      return t("detail.contexts.labelArchitecture")
    case "battery_level":
      return t("detail.contexts.labelBatteryLevel")
    case "battery_status":
      return t("detail.contexts.labelBatteryStatus")
    case "orientation":
      return t("detail.contexts.labelOrientation")
    case "memory_size":
      return t("detail.contexts.labelMemorySize")
    case "free_memory":
      return t("detail.contexts.labelFreeMemory")
    case "usable_memory":
      return t("detail.contexts.labelUsableMemory")
    case "boot_time":
      return t("detail.contexts.labelBootTime")
    default:
      return key
  }
}

const cultureFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "calendar":
      return t("detail.contexts.labelCalendar")
    case "display_name":
      return t("detail.contexts.labelDisplayName")
    case "locale":
      return t("detail.contexts.labelLocale")
    case "is_24_hour_format":
      return t("detail.contexts.labelUses24hFormat")
    case "timezone":
      return t("detail.contexts.labelTimezone")
    default:
      return key
  }
}

const traceFieldLabel = (key: string, t: TFunction<"issues">): string => {
  switch (key) {
    case "trace_id":
      return t("detail.contexts.labelTraceId")
    case "span_id":
      return t("detail.contexts.labelSpanId")
    case "parent_span_id":
      return t("detail.contexts.labelParentSpanId")
    case "op":
      return t("detail.contexts.labelOperationName")
    case "status":
      return t("detail.contexts.labelStatus")
    case "exclusive_time":
      return t("detail.contexts.labelExclusiveTime")
    case "client_sample_rate":
      return t("detail.contexts.labelClientSampleRate")
    case "origin":
      return t("detail.contexts.labelOrigin")
    case "data":
      return t("detail.contexts.labelData")
    default:
      return key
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

export const contextFieldLabel = (type: string, key: string, t: TFunction<"issues">): string => {
  switch (type) {
    case "user":
      return userFieldLabel(key, t)
    case "browser":
      return browserFieldLabel(key, t)
    case "runtime":
      return runtimeFieldLabel(key, t)
    case "os":
      return osFieldLabel(key, t)
    case "app":
      return appFieldLabel(key, t)
    case "device":
      return deviceFieldLabel(key, t)
    case "culture":
      return cultureFieldLabel(key, t)
    case "trace":
      return traceFieldLabel(key, t)
    default:
      return key
  }
}
