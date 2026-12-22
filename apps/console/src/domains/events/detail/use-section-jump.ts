import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from "react"

const openSection = (id: string): HTMLElement | null => {
  const target = document.getElementById(id)
  if (target === null) return null
  const trigger = target.querySelector<HTMLButtonElement>('[data-slot="event-section-trigger"]')
  if (trigger?.getAttribute("aria-expanded") === "false") trigger.click()
  return target
}

export function useSectionJump(): {
  readonly renderAllSections: boolean
  readonly jumpTo: (id: string) => (clickEvent: MouseEvent<HTMLAnchorElement>) => void
} {
  const [renderAllSections, setRenderAllSections] = useState(false)
  const [jumpCount, setJumpCount] = useState(0)
  const pendingJumpIdRef = useRef<string | null>(null)

  const requestJump = (id: string, updateHash: boolean) => {
    if (openSection(id) === null) return
    if (updateHash) window.history.replaceState(null, "", `#${id}`)
    pendingJumpIdRef.current = id
    setRenderAllSections(true)
    setJumpCount((count) => count + 1)
  }
  const jumpFromHash = useEffectEvent((id: string) => {
    requestJump(id, false)
  })

  const jumpTo = (id: string) => (clickEvent: MouseEvent<HTMLAnchorElement>) => {
    clickEvent.preventDefault()
    requestJump(id, true)
  }

  useEffect(() => {
    const pendingJumpId = pendingJumpIdRef.current
    if (pendingJumpId === null) return undefined
    pendingJumpIdRef.current = null
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(pendingJumpId)
      if (target !== null) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
      }
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [jumpCount])

  useEffect(() => {
    const onHashChange = () => {
      const id = window.location.hash.slice(1)
      if (id !== "") jumpFromHash(id)
    }
    if (window.location.hash !== "") onHashChange()
    window.addEventListener("hashchange", onHashChange)
    return () => {
      window.removeEventListener("hashchange", onHashChange)
    }
  }, [])

  return { renderAllSections, jumpTo }
}
