import { Option, Schema } from "effect"
import { useCallback, useSyncExternalStore } from "react"

import { readStored, writeStored } from "#/shared/lib/storage.ts"

const READ_EVENT = "watchpost:issue-read"
const READ_LIMIT = 1000

const idsOf = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))

export function useIssueReadState(key: string) {
  const subscribe = useCallback(
    (callback: () => void) => {
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) callback()
      }
      window.addEventListener("storage", onStorage)
      window.addEventListener(READ_EVENT, callback)
      return () => {
        window.removeEventListener("storage", onStorage)
        window.removeEventListener(READ_EVENT, callback)
      }
    },
    [key],
  )
  const snapshot = useSyncExternalStore(
    subscribe,
    () => readStored(key).pipe(Option.getOrElse(() => "[]")),
    () => "[]",
  )
  const read = new Set(Option.getOrElse(idsOf(snapshot), () => []))
  return {
    read,
    markRead: (ids: string | readonly string[]) => {
      const next = new Set([...(typeof ids === "string" ? [ids] : ids), ...read])
      writeStored(key, JSON.stringify([...next].slice(0, READ_LIMIT)))
      window.dispatchEvent(new Event(READ_EVENT))
    },
  }
}
