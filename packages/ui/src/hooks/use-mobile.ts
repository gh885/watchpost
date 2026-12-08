import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(`(width < ${breakpoint}px)`)
      mql.addEventListener("change", onChange)
      return () => {
        mql.removeEventListener("change", onChange)
      }
    },
    [breakpoint],
  )
  const getSnapshot = React.useCallback(
    () => window.matchMedia(`(width < ${breakpoint}px)`).matches,
    [breakpoint],
  )
  return React.useSyncExternalStore(subscribe, getSnapshot, () => false)
}
