import { useState, type RefCallback } from "react"

function findScrollRoot(element: HTMLElement): HTMLElement | null {
  let current = element.parentElement
  while (current !== null && current !== document.body && current !== document.documentElement) {
    const { overflowY } = getComputedStyle(current)
    if (overflowY === "auto" || overflowY === "scroll") return current
    current = current.parentElement
  }
  return null
}

export function useStuck(top: number): {
  readonly ref: RefCallback<HTMLElement>
  readonly stuck: boolean
} {
  const [stuck, setStuck] = useState(false)
  const ref: RefCallback<HTMLElement> = (element) => {
    if (element === null) return undefined
    if (typeof CSS !== "undefined" && CSS.supports("container-type: scroll-state")) return undefined
    const root = findScrollRoot(element)
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry === undefined) return
        setStuck(entry.intersectionRatio < 1 && entry.boundingClientRect.top <= top + 1)
      },
      {
        root,
        threshold: [1],
        rootMargin: `-${top + 1}px 0px 0px 0px`,
      },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }
  return { ref, stuck }
}
