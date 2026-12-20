import { Option } from "effect"
import { useCallback } from "react"

import { useStoredState } from "#/shared/lib/storage.ts"

const STORAGE_KEY = "watchpost.issue-detail.aside"

const parseAsideOpen = (raw: Option.Option<string>): boolean =>
  Option.getOrElse(raw, () => "open") !== "closed"

const serializeAsideOpen = (open: boolean): string => (open ? "open" : "closed")

export function useAsideOpen(): readonly [boolean, () => void] {
  const [open, , updateOpen] = useStoredState(STORAGE_KEY, parseAsideOpen, serializeAsideOpen, true)

  const toggle = useCallback(() => {
    updateOpen((current) => !current)
  }, [updateOpen])

  return [open, toggle]
}
