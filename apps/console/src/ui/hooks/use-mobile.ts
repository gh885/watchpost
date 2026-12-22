import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const subscribe = (onChange: () => void) => {
    const mql = window.matchMedia(`(width < ${breakpoint}px)`)
    mql.addEventListener("change", onChange)
    return () => {
      mql.removeEventListener("change", onChange)
    }
  }
  const getSnapshot = () => window.matchMedia(`(width < ${breakpoint}px)`).matches
  return React.useSyncExternalStore(subscribe, getSnapshot, () => false)
}
