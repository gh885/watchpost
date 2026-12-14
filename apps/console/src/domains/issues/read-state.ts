import { Option, Schema } from "effect"
import { useSyncExternalStore } from "react"

import { readStored, writeStored } from "#/shared/lib/storage.ts"

const READ_EVENT = "watchpost:issue-read"
const READ_LIMIT = 1000

const idsOf = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))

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
