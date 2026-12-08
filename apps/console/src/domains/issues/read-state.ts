import { useSyncExternalStore } from "react"

const READ_EVENT = "watchpost:issue-read"
const READ_LIMIT = 1000

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(READ_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(READ_EVENT, callback)
  }
}

export function useIssueReadState(key: string) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key) ?? "[]"
      } catch {
        return "[]"
      }
    },
    () => "[]",
  )
  let parsed: unknown
  try {
    parsed = JSON.parse(snapshot)
  } catch {
    parsed = []
  }
  const read = new Set(
    Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [],
  )
  return {
    read,
    markRead: (ids: string | ReadonlyArray<string>) => {
      try {
        const next = new Set([...(typeof ids === "string" ? [ids] : ids), ...read])
        window.localStorage.setItem(key, JSON.stringify([...next].slice(0, READ_LIMIT)))
        window.dispatchEvent(new Event(READ_EVENT))
      } catch {
        return
      }
    },
  }
}
