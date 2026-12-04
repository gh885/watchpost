import type { TFunction } from "i18next"

export const PREVIEW_PROJECT = { id: "4511143057817600", slug: "javascript-vue" } as const

export const PREVIEW_ISSUES = [
  {
    id: "JAVASCRIPT-VUE-2",
    type: "TypeError",
    message: "map",
    path: "/checkout",
    lastSeen: 15,
    age: 20,
    events: 6,
    users: 6,
    peak: 4,
    level: "error",
    priority: "high",
    status: "unresolved",
  },
  {
    id: "JAVASCRIPT-VUE-3",
    type: "Error",
    message: "fetch",
    path: "/api/orders",
    lastSeen: 21,
    age: 23,
    events: 3,
    users: 3,
    peak: 3,
    level: "error",
    priority: "high",
    status: "unresolved",
  },
  {
    id: "JAVASCRIPT-VUE-4",
    type: "RangeError",
    message: "time",
    path: "/dashboard",
    lastSeen: 24,
    age: 24,
    events: 2,
    users: 2,
    peak: 2,
    level: "warning",
    priority: "medium",
    status: "unresolved",
  },
] as const

export type PreviewIssue = (typeof PREVIEW_ISSUES)[number]

export function previewMessage(message: string, t: TFunction<"issues">): string {
  switch (message) {
    case "map":
      return t("preview.mapError")
    case "fetch":
      return t("preview.fetchError")
    default:
      return t("preview.timeError")
  }
}
