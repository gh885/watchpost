import { useCallback, useEffect, useState } from "react"

const STORAGE_KEY = "watchpost.issue-detail.aside"

function readAsideOpen(): boolean {
  try {
    return globalThis.localStorage.getItem(STORAGE_KEY) !== "closed"
  } catch {
    return true
  }
}

function writeAsideOpen(open: boolean): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, open ? "open" : "closed")
  } catch {
    return
  }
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
