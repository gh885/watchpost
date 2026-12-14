import { Option } from "effect"
import { useCallback, useEffect, useState } from "react"

import { readStored, writeStored } from "#/shared/lib/storage.ts"

const STORAGE_KEY = "watchpost.issue-detail.aside"

const readAsideOpen = (): boolean =>
  readStored(STORAGE_KEY).pipe(
    Option.getOrElse(() => "open"),
    (value) => value !== "closed",
  )

const writeAsideOpen = (open: boolean): void => {
  writeStored(STORAGE_KEY, open ? "open" : "closed")
}

export function useAsideOpen(): readonly [boolean, () => void] {
  const [open, setOpen] = useState(readAsideOpen)

  useEffect(() => {
    writeAsideOpen(open)
  }, [open])

  const toggle = useCallback(() => {
    setOpen((current) => !current)
  }, [])

  return [open, toggle]
}
