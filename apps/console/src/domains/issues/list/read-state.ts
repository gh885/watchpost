import { Option, Schema } from "effect"
import { useCallback, useMemo } from "react"

import { useStoredState } from "#/shared/lib/storage.ts"

const READ_LIMIT = 1000
const EMPTY_IDS: readonly string[] = []

const idsOf = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))

const parseIds = (raw: Option.Option<string>): readonly string[] =>
  Option.flatMap(raw, idsOf).pipe(Option.getOrElse(() => EMPTY_IDS))

const serializeIds = (ids: readonly string[]): string => JSON.stringify(ids.slice(0, READ_LIMIT))

export function useIssueReadState(key: string) {
  const [ids, , updateIds] = useStoredState(key, parseIds, serializeIds, EMPTY_IDS)
  const read = useMemo(() => new Set(ids), [ids])
  const markRead = useCallback(
    (nextIds: string | readonly string[]) => {
      updateIds((previous) => [
        ...new Set([...(typeof nextIds === "string" ? [nextIds] : nextIds), ...previous]),
      ])
    },
    [updateIds],
  )
  return { read, markRead }
}
